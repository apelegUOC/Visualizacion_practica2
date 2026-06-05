"""
draft.py — Extracción y preparación del Draft.

Responsabilidades:
  - Extraer columnas relevantes de Draft_info
  - Detectar completitud del draft (draft_completeness)
  - FIX C-1: Filtrar a draft_completeness == "Completa" antes del split (D-06)
  - Construir matchups y series_id (aislamiento temporal D-07)
  - Devolver teams_df y players_df limpios
  - Extraer picks_df y bans_df para el ETL de presencia
"""

import pandas as pd
import numpy as np


# ─────────────────────────────────────────────
# Columnas del draft
# ─────────────────────────────────────────────
DRAFT_COLS = [
    "gameid", "league", "split", "playoffs", "date", "game", "patch",
    "participantid", "side", "position", "playername", "playerid",
    "teamname", "teamid", "firstPick", "champion",
    "ban1", "ban2", "ban3", "ban4", "ban5",
    "pick1", "pick2", "pick3", "pick4", "pick5",
    "gamelength", "result",
]
BAN_COLS = ["ban1", "ban2", "ban3", "ban4", "ban5"]
PICK_COLS = ["pick1", "pick2", "pick3", "pick4", "pick5"]


# ─────────────────────────────────────────────
# Funciones públicas
# ─────────────────────────────────────────────

def extract_draft_info(df: pd.DataFrame) -> pd.DataFrame:
    """
    Extrae las columnas de draft y ordena cronológicamente.
    """
    draft = df[DRAFT_COLS].copy()
    draft["date"] = pd.to_datetime(draft["date"])
    draft = draft.sort_values(["date", "gameid"])
    return draft


def evaluate_completeness(draft: pd.DataFrame) -> pd.DataFrame:
    """
    Añade la columna 'draft_completeness' a cada fila:
      - 'Completa'      : hay picks Y bans
      - 'Sin orden'     : hay champion y bans pero no pick-order
      - 'Solo bans'     : hay bans pero no champion ni pick-order
      - 'Nada'          : sin picks ni bans ni champion
      - 'Indeterminado' : cualquier otro caso
    """
    draft = draft.copy()
    draft["any_ban"] = draft[BAN_COLS].notna().any(axis=1)
    draft["any_pick"] = draft[PICK_COLS].notna().any(axis=1)
    draft["any_champ"] = draft["champion"].notna()

    status = (
        draft.groupby("gameid")[["any_champ", "any_ban", "any_pick"]]
        .any()
        .reset_index()
    )

    conditions = [
        status["any_ban"] & status["any_pick"],
        status["any_champ"] & status["any_ban"] & ~status["any_pick"],
        ~status["any_champ"] & status["any_ban"] & ~status["any_pick"],
        ~status["any_champ"] & ~status["any_ban"] & ~status["any_pick"],
    ]
    status["draft_completeness"] = np.select(
        conditions,
        ["Completa", "Sin orden", "Solo bans", "Nada"],
        default="Indeterminado",
    )

    draft = draft.merge(
        status[["gameid", "draft_completeness"]], on="gameid", how="left"
    )
    draft = draft.drop(columns=["any_ban", "any_pick", "any_champ"])
    return draft


def build_matchups(draft: pd.DataFrame) -> pd.DataFrame:
    """Añade columna 'matchup' (par de equipos ordenado alfabéticamente)."""
    draft = draft.copy()
    draft["matchup"] = draft.groupby("gameid")["teamname"].transform(
        lambda x: "-".join(sorted(x.dropna().unique()))
    )
    return draft


def build_series_ids(draft: pd.DataFrame) -> pd.DataFrame:
    """
    Construye 'series_id' detectando cuándo comienza una nueva serie
    para cada matchup.

    Lógica:
      - Es nueva serie si: game == 1, o han pasado más de 12h, o es el primer
        registro del matchup (time_diff NaN).
    """
    cols_base = ["gameid", "matchup", "date", "game", "patch", "league"]
    games = (
        draft[cols_base]
        .drop_duplicates()
        .sort_values(["date", "gameid"])
        .copy()
    )

    games["prev_game"] = games.groupby("matchup")["game"].shift(1)
    games["time_diff_hours"] = (
        games.groupby("matchup")["date"].diff().dt.total_seconds() / 3600
    )

    games["is_new_series"] = (
        (games["game"] == 1)
        | (games["time_diff_hours"] > 12)
        | (games["time_diff_hours"].isna())
    )

    games["series_num"] = (
        games.groupby("matchup")["is_new_series"].cumsum().astype(str)
    )
    games["series_id"] = games["matchup"] + "_S" + games["series_num"]

    draft = draft.merge(games[["gameid", "series_id"]], on="gameid", how="left")
    return draft, games


def split_teams_players(draft: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Divide en teams_df (filas de equipo) y players_df (filas de jugador).
    Calcula won_series en teams_df y lo propaga a players_df.
    """
    teams_df = draft[draft["position"] == "team"].copy()
    players_df = draft[draft["position"] != "team"].copy()

    # Resultados de serie (calculado solo en teams para no multiplicar x5)
    teams_df["team_wins_so_far"] = teams_df.groupby(
        ["series_id", "teamname"]
    )["result"].cumsum()
    teams_df["team_total_wins"] = teams_df.groupby(
        ["series_id", "teamname"]
    )["result"].transform("sum")

    max_wins = teams_df.groupby("series_id")["team_total_wins"].transform("max")
    teams_df["won_series"] = (teams_df["team_total_wins"] == max_wins).astype(int)

    players_df = players_df.merge(
        teams_df[["gameid", "teamname", "won_series"]],
        on=["gameid", "teamname"],
        how="left",
    )

    return teams_df, players_df


def build_draft_dataframes(
    df: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """
    Pipeline completo de extracción del draft.

    FIX C-1 (D-06): Se filtra a draft_completeness == 'Completa' antes
    de construir teams_df y players_df. Los juegos 'Indeterminado' se
    excluyen del análisis de picks y bans.

    Returns:
        (teams_df, players_df, games_df)
    """
    draft = extract_draft_info(df)
    draft = evaluate_completeness(draft)

    # ── FIX C-1: Filtro previo al split (D-06) ──────────────────────────
    n_total = draft["gameid"].nunique()
    draft_completa = draft[draft["draft_completeness"] == "Completa"].copy()
    n_excluidos = n_total - draft_completa["gameid"].nunique()
    if n_excluidos > 0:
        print(
            f"[draft] INFO: {n_excluidos} partidas excluidas por "
            f"draft_completeness != 'Completa'."
        )
    # ─────────────────────────────────────────────────────────────────────

    draft_completa = build_matchups(draft_completa)
    draft_completa, games_df = build_series_ids(draft_completa)
    teams_df, players_df = split_teams_players(draft_completa)

    return teams_df, players_df, games_df


def extract_picks(players_df: pd.DataFrame) -> pd.DataFrame:
    """
    Extrae picks_df limpio desde players_df.
    Normaliza nombres de posición a minúsculas.
    """
    picks = players_df[["gameid", "league", "patch", "position", "champion"]].dropna().copy()
    picks["position"] = picks["position"].str.lower()
    return picks


def extract_bans(teams_df: pd.DataFrame) -> pd.DataFrame:
    """
    Extrae bans_df desde teams_df mediante melt.
    drop_duplicates a nivel (gameid, champion) garantiza unicidad por partida.
    En LoL dos equipos no pueden banear el mismo campeón en la misma partida,
    pero el melt genera 2 filas si ambos banearan lo mismo (imposible), así
    que el drop_duplicates es una garantía defensiva.
    """
    bans_raw = teams_df[["gameid", "league", "patch"] + BAN_COLS].copy()
    bans = (
        bans_raw.melt(
            id_vars=["gameid", "league", "patch"],
            value_vars=BAN_COLS,
            value_name="champion",
        )
        .dropna()
        [["gameid", "league", "patch", "champion"]]
        .drop_duplicates(subset=["gameid", "champion"])
    )
    return bans


def extract_synergies(players_df: pd.DataFrame) -> pd.DataFrame:
    """
    Extrae las sinergias de los equipos agrupando por gameid y teamname.
    Combina las posiciones mid/jng y bot/sup para su análisis de frecuencia.
    """
    df = players_df.copy()
    df["position"] = df["position"].str.lower()
    
    team_comps = df.pivot_table(
        index=['league', 'gameid', 'teamname'], 
        columns='position', 
        values='champion', 
        aggfunc='first'
    ).reset_index()
    
    for pos in ['jng', 'mid', 'bot', 'sup']:
        if pos not in team_comps.columns:
            team_comps[pos] = None

    team_comps['mid_jng_duo'] = team_comps['jng'] + " & " + team_comps['mid']
    team_comps['bot_sup_duo'] = team_comps['bot'] + " & " + team_comps['sup']
    
    return team_comps[['league', 'gameid', 'teamname', 'mid_jng_duo', 'bot_sup_duo']]
