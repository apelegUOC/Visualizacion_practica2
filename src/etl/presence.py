"""
presence.py — Motores matemáticos de cálculo de presencia.

Responsabilidades:
  - calcular_meta_global(): Nivel 1 (picks + bans, sin roles)
  - calcular_meta_ponderado_por_rol(): Nivel 1.5 (proxy de bans ponderados)
  - build_context_dataframes(): prepara picks/bans contextualizados por formato

Invariantes garantizadas (ver tests T-04 a T-06):
  - presence_rate ∈ [0, 100]
  - sum(weights) ≈ 1.0 por (liga, campeón) cuando hay picks
  - rankings con method='min' (empates explícitos, D-04)
  - NUNCA se distribuye peso uniforme entre todos los roles (D-05-v2)

Lógica de fallback de roles (D-05-v2):
  Nivel 1: Champion tiene picks en esta liga → pesos propios (flex rate local)
  Nivel 2: Champion sin picks en esta liga, pero sí en otras del mismo parche
           → usar distribución global del parche como proxy
  Nivel 3: Champion sin picks en NINGUNA liga del parche (permaban global)
           → excepción documentada, se excluye del heatmap de roles
"""

import pandas as pd
import numpy as np

ROLES_STD = ["top", "jng", "mid", "bot", "sup"]


# ─────────────────────────────────────────────
# Nivel 1: Meta Global (sin roles)
# ─────────────────────────────────────────────

def calcular_meta_global(
    picks_df: pd.DataFrame,
    bans_df: pd.DataFrame,
    total_games_df: pd.DataFrame,
) -> pd.DataFrame:
    """
    Calcula la presencia absoluta de cada campeón por liga.

    Lógica:
      1. Une picks y bans únicos por (gameid, champion)
      2. Cuenta apariciones totales por (liga, champion)
      3. Cruza con total_games_df para obtener presence_rate
      4. Calcula rank_global con method='min' (D-04)

    Args:
        picks_df: DataFrame con columnas [gameid, league, champion]
        bans_df:  DataFrame con columnas [gameid, league, champion]
        total_games_df: DataFrame con columnas [league, total_games]

    Returns:
        DataFrame con [league, champion, sample_size, total_games,
                       presence_rate, rank_global]
    """
    presencia = pd.concat([
        picks_df[["gameid", "league", "champion"]],
        bans_df[["gameid", "league", "champion"]],
    ]).drop_duplicates(subset=["gameid", "champion"])

    counts = (
        presencia.groupby(["league", "champion"])
        .size()
        .reset_index(name="sample_size")
    )

    df_final = counts.merge(
        total_games_df[["league", "total_games"]], on="league", how="left"
    )
    df_final["presence_rate"] = (
        df_final["sample_size"] / df_final["total_games"]
    ) * 100

    df_final["rank_global"] = (
        df_final.groupby("league")["presence_rate"]
        .rank(ascending=False, method="min")
        .astype(int)
    )

    cols = ["league", "champion", "sample_size", "total_games",
            "presence_rate", "rank_global"]
    return df_final[cols].sort_values(["league", "rank_global"])


# ─────────────────────────────────────────────
# Nivel 1.5: Meta Ponderado por Rol
# ─────────────────────────────────────────────

def calcular_meta_ponderado_por_rol(
    picks_df: pd.DataFrame,
    bans_df: pd.DataFrame,
    total_games_df: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Calcula la presencia ponderada por rol distribuyendo los bans regionales
    según el Flex Rate de cada campeón (D-05-v2).

    Lógica de fallback de tres niveles:
      Nivel 1 (normal): champion tiene picks en la liga
                        → peso = picks_rol / total_picks_liga
      Nivel 2 (cross-league): champion tiene bans en la liga pero 0 picks,
                              y existe en otras ligas del parche
                              → peso = distribución global del parche
      Nivel 3 (permaban global): 0 picks en ninguna liga del parche
                                  → excepción documentada, se excluye del heatmap

    NUNCA se usa distribución uniforme entre todos los roles (D-05-v2).

    Args:
        picks_df:       DataFrame con [gameid, league, champion, position].
                        Debe contener TODAS las ligas del parche/contexto
                        para que el fallback cross-league funcione.
        bans_df:        DataFrame con [gameid, league, champion]
        total_games_df: DataFrame con [league, total_games]

    Returns:
        (meta_roles_df, exceptions_df)
        - meta_roles_df: [league, position, champion, sample_size,
                          total_games, presence_rate, rank_in_role]
        - exceptions_df: [champion, league, exception_type, detail]
          (vacío si no hay excepciones)
    """
    # ── 1. Picks por (liga, champion, posición) ──────────────────────────
    picks_rol = (
        picks_df.groupby(["league", "champion", "position"])
        .size()
        .reset_index(name="picks")
    )
    picks_por_liga = (
        picks_rol.groupby(["league", "champion"])["picks"]
        .sum()
        .reset_index(name="total_picks_liga")
    )

    # Pesos liga-locales (Flex Rate regional)
    pesos = picks_rol.merge(picks_por_liga, on=["league", "champion"])
    pesos["weight"] = pesos["picks"] / pesos["total_picks_liga"]

    # ── 2. Bans por (liga, champion) ─────────────────────────────────────
    bans_region = (
        bans_df.groupby(["league", "champion"])
        .size()
        .reset_index(name="total_bans")
    )

    # ── 3. Champions con bans en una liga pero 0 picks en ESA liga ───────
    idx_pesos = pesos.set_index(["league", "champion"]).index
    idx_bans = bans_region.set_index(["league", "champion"]).index
    bans_sin_picks_local = bans_region[~idx_bans.isin(idx_pesos)].copy()

    exceptions = []

    if not bans_sin_picks_local.empty:
        # ── Nivel 2: Distribución global del parche (cross-league) ───────
        # Picks de TODAS las ligas agrupados por (champion, position)
        picks_global_rol = (
            picks_df.groupby(["champion", "position"])
            .size()
            .reset_index(name="global_picks")
        )
        picks_global_total = (
            picks_global_rol.groupby("champion")["global_picks"]
            .sum()
            .reset_index(name="total_global_picks")
        )
        pesos_globales = picks_global_rol.merge(picks_global_total, on="champion")
        pesos_globales["weight"] = (
            pesos_globales["global_picks"] / pesos_globales["total_global_picks"]
        )

        champs_con_picks_global = set(picks_df["champion"].dropna().unique())

        fallback_rows = []
        for _, row in bans_sin_picks_local.iterrows():
            champ = row["champion"]
            league = row["league"]

            if champ in champs_con_picks_global:
                # Nivel 2: usar pesos globales del parche
                global_weights = pesos_globales[
                    pesos_globales["champion"] == champ
                ]
                for _, gw in global_weights.iterrows():
                    fallback_rows.append({
                        "league": league,
                        "champion": champ,
                        "position": gw["position"],
                        "picks": 0,
                        "total_picks_liga": 0,
                        "weight": gw["weight"],
                        "fallback": "cross_league",
                    })
            else:
                # Nivel 3: permaban global
                ban_count_in_league = bans_region[
                    (bans_region["champion"] == champ) & (bans_region["league"] == league)
                ]["total_bans"].iloc[0]
                
                total_games_in_league = total_games_df[
                    total_games_df["league"] == league
                ]["total_games"].iloc[0]
                
                ban_rate = ban_count_in_league / total_games_in_league
                
                if ban_rate > 0.30:
                    ligas_con_bans = bans_region[
                        bans_region["champion"] == champ
                    ]["league"].tolist()
                    exceptions.append({
                        "champion": champ,
                        "league": league,
                        "exception_type": "permaban_global",
                        "detail": (
                            f"0 picks globales. "
                            f"Ban rate {ban_rate*100:.1f}% en {league}. "
                            f"Baneado en: {', '.join(set(ligas_con_bans))}"
                        ),
                    })
                # Si ban_rate <= 0.30, se ignora completamente (pocketpick situacional)
                # No se añade a fallback_rows → excluido del heatmap de roles

        if fallback_rows:
            df_fb = pd.DataFrame(fallback_rows)
            # Asegurar columnas homogéneas con pesos (fallback es info interna)
            if "fallback" not in pesos.columns:
                pesos["fallback"] = "local"
            pesos = pd.concat([pesos, df_fb], ignore_index=True)
        elif "fallback" not in pesos.columns:
            pesos["fallback"] = "local"
    else:
        if "fallback" not in pesos.columns:
            pesos["fallback"] = "local"

    # ── 4. Distribución de bans con pesos calculados ─────────────────────
    df_ponderado = pesos.merge(
        bans_region, on=["league", "champion"], how="left"
    )
    df_ponderado["total_bans"] = df_ponderado["total_bans"].fillna(0)
    df_ponderado["bans_ponderados"] = (
        df_ponderado["total_bans"] * df_ponderado["weight"]
    )
    df_ponderado["sample_size"] = (
        df_ponderado["picks"] + df_ponderado["bans_ponderados"]
    )

    # ── 5. Tasas y rankings ───────────────────────────────────────────────
    df_final = df_ponderado.merge(
        total_games_df[["league", "total_games"]], on="league", how="left"
    )
    df_final["presence_rate"] = (
        df_final["sample_size"] / df_final["total_games"]
    ) * 100

    df_final["rank_in_role"] = (
        df_final.groupby(["league", "position"])["presence_rate"]
        .rank(ascending=False, method="min")
        .astype(int)
    )

    cols = ["league", "position", "champion", "sample_size",
            "total_games", "presence_rate", "rank_in_role"]
    result = df_final[cols].sort_values(["league", "position", "rank_in_role"])

    exceptions_df = pd.DataFrame(
        exceptions,
        columns=["champion", "league", "exception_type", "detail"]
    ) if exceptions else pd.DataFrame(
        columns=["champion", "league", "exception_type", "detail"]
    )

    return result, exceptions_df


# ─────────────────────────────────────────────
# Utilidad: preparación de contextos
# ─────────────────────────────────────────────

def build_context_dataframes(
    games_df: pd.DataFrame,
    picks_df: pd.DataFrame,
    bans_df: pd.DataFrame,
) -> tuple:
    """
    Clasifica cada partida en 'Contexto_Bo1' o 'Contexto_Series'
    y propaga el contexto a picks_df y bans_df.

    Returns:
        (games_df_con_contexto, picks_context, bans_context)
    """
    max_games_per_series = games_df.groupby("series_id")["game"].transform("max")
    games_df = games_df.copy()
    games_df["contexto_formato"] = (
        max_games_per_series.map(
            lambda x: "Contexto_Bo1" if x == 1 else "Contexto_Series"
        )
    )

    context_cols = ["gameid", "contexto_formato"]
    picks_context = picks_df.merge(games_df[context_cols], on="gameid", how="left")
    bans_context = bans_df.merge(games_df[context_cols], on="gameid", how="left")

    return games_df, picks_context, bans_context
