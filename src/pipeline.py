import sys
from pathlib import Path
import pandas as pd

# Añadir el root de final_project al path para poder importar los módulos de ETL locales
root_path = Path(__file__).resolve().parent.parent
sys.path.append(str(root_path))

from src.etl import loader, draft, presence, divergence

def run_section1_decoupling(df: pd.DataFrame, export_path: Path):
    """
    Motor 1: Evaluación Estructural (Decoupling & Fearless).
    """
    print("--- Ejecutando Sección 1: Decoupling ---")
    teams_df, players_df, games_df = draft.build_draft_dataframes(df)
    
    max_games_per_series = games_df.groupby("series_id")["game"].transform("max")
    games_df["contexto_formato"] = max_games_per_series.map(
        lambda x: "Contexto_Bo1" if x == 1 else "Contexto_Series"
    )
    
    out_path = export_path / "section1"
    out_path.mkdir(parents=True, exist_ok=True)
    
    team_data = teams_df.merge(games_df[['gameid', 'contexto_formato']], on='gameid', how='left')
    team_data = team_data.dropna(subset=['side', 'firstPick', 'game', 'result'])
    team_data['firstPick'] = team_data['firstPick'].astype(int)
    
    team_data_all = team_data.copy()
    team_data_all['contexto_formato'] = 'ALL'
    team_data = pd.concat([team_data, team_data_all], ignore_index=True)
    
    # 1.1 Distribución (Adopción)
    dist_df = team_data.groupby(['contexto_formato', 'side', 'firstPick']).size().reset_index(name='games_count')
    total_games_ctx = team_data.groupby('contexto_formato')['gameid'].nunique().reset_index(name='total_games')
    dist_df = dist_df.merge(total_games_ctx, on='contexto_formato')
    dist_df['percentage'] = (dist_df['games_count'] / dist_df['total_games']) * 100
    dist_df.to_csv(out_path / "vis1_1_distribution.csv", index=False)
    
    # 1.2 Fearless (Devaluación del First Pick)
    fearless_df = team_data.groupby(['contexto_formato', 'game', 'firstPick']).agg(
        total_games=('result', 'count'), wins=('result', 'sum')
    ).reset_index()
    fearless_df['winrate'] = (fearless_df['wins'] / fearless_df['total_games']) * 100
    fearless_df.to_csv(out_path / "vis1_2_fearless.csv", index=False)
    
    # 1.3 Matriz Global
    matrix_df = team_data.groupby(['contexto_formato', 'side', 'firstPick']).agg(
        total_games=('result', 'count'), wins=('result', 'sum')
    ).reset_index()
    matrix_df['winrate'] = (matrix_df['wins'] / matrix_df['total_games']) * 100
    matrix_df.to_csv(out_path / "vis1_3_matrix.csv", index=False)

    # 1.4 Matriz por Game
    matrix_game_df = team_data.groupby(['contexto_formato', 'game', 'side', 'firstPick']).agg(
        total_games=('result', 'count'), wins=('result', 'sum')
    ).reset_index()
    matrix_game_df['winrate'] = (matrix_game_df['wins'] / matrix_game_df['total_games']) * 100
    matrix_game_df.to_csv(out_path / "vis1_4_matrix_game.csv", index=False)
    
    print(f"[pipeline] Archivos exportados en {out_path}")

def run_section2_advanced(df: pd.DataFrame, export_path: Path):
    """
    Motor 2: Meta y Ritmo (Divergencia Regional, Snowball y Evolución Temporal).
    """
    print("--- Ejecutando Sección 2: Meta y Ritmo ---")
    
    df['golddiffat15'] = pd.to_numeric(df['golddiffat15'], errors='coerce')
    df['result'] = pd.to_numeric(df['result'], errors='coerce')
    
    df_eval = draft.evaluate_completeness(df)
    df_valid = df_eval[df_eval['draft_completeness'] == 'Completa'].copy()
    df_valid = df_valid[df_valid['patch'] != '16.11']
    
    regiones_validas = ['LEC', 'LCS', 'LCK', 'LPL', 'EWC', 'FST']
    df_valid = df_valid[df_valid['league'].isin(regiones_validas)]
    
    out_path = export_path / "section2"
    out_path.mkdir(parents=True, exist_ok=True)
    
    team_data = df_valid[df_valid['position'] == 'team'].copy()
    player_data = df_valid[df_valid['position'] != 'team'].copy()
    
    # 2.2 Snowball Minuto 15 (usamos df general filtrado por ligas, no df_valid, para incluir a LPL)
    df_team_all = df[(df['position'] == 'team') & (df['league'].isin(regiones_validas)) & (df['patch'] != '16.11')].copy()
    snowball_data = df_team_all[(df_team_all['golddiffat15'] >= 1500) & (df_team_all['league'] != 'FST')].copy()
    
    vis2_snowball = snowball_data.groupby(['patch', 'league']).agg(
        total_snowball_games=('result', 'count'), wins=('result', 'sum')
    ).reset_index()
    vis2_snowball['winrate'] = (vis2_snowball['wins'] / vis2_snowball['total_snowball_games']) * 100
    
    # Añadimos ALL global por parche para el Snowball
    global_snowball = snowball_data.groupby(['patch']).agg(
        total_snowball_games=('result', 'count'), wins=('result', 'sum')
    ).reset_index()
    global_snowball['league'] = 'ALL'
    global_snowball['winrate'] = (global_snowball['wins'] / global_snowball['total_snowball_games']) * 100
    vis2_snowball = pd.concat([vis2_snowball, global_snowball], ignore_index=True)
    
    vis2_snowball.to_csv(out_path / "vis2_2_snowball.csv", index=False)
    
    # 2.3 Bump Chart y 2.1 Top 5 Global
    bans = draft.extract_bans(team_data)
    games_per_patch = df_valid.groupby('patch')['gameid'].nunique().reset_index(name='patch_games')
    
    patch_picks = player_data.groupby(['patch', 'champion'])['gameid'].nunique().reset_index(name='picks')
    patch_bans = bans.groupby(['patch', 'champion'])['gameid'].nunique().reset_index(name='bans')
    
    patch_pres = pd.merge(patch_picks, patch_bans, on=['patch', 'champion'], how='outer').fillna(0)
    patch_pres['presence'] = patch_pres['picks'] + patch_pres['bans']
    
    all_patches = df_valid['patch'].unique()
    all_champions = pd.concat([player_data['champion'], bans['champion']]).dropna().unique()
    idx = pd.MultiIndex.from_product([all_patches, all_champions], names=['patch', 'champion'])
    patch_pres = patch_pres.set_index(['patch', 'champion']).reindex(idx).fillna(0).reset_index()
    
    vis2_bump = pd.merge(patch_pres, games_per_patch, on='patch')
    vis2_bump['presence_rate'] = (vis2_bump['presence'] / vis2_bump['patch_games']) * 100
    vis2_bump['rank'] = vis2_bump.groupby('patch')['presence_rate'].rank(ascending=False, method='first')
    
    # Extraemos el Top 5
    vis2_top5 = vis2_bump[vis2_bump['rank'] <= 5].copy()
    vis2_top5.to_csv(out_path / "vis2_1_top5.csv", index=False)
    
    # Filtramos para el Bump Chart solo los que tocaron el Top 15 alguna vez
    top_ever = vis2_bump[vis2_bump['rank'] <= 15]['champion'].unique()
    vis2_bump = vis2_bump[vis2_bump['champion'].isin(top_ever)]
    vis2_bump[['patch', 'champion', 'presence_rate', 'rank']].sort_values(['patch', 'rank']).to_csv(out_path / "vis2_3_bump.csv", index=False)
    
    # 2.4 Top 5 por Rol (Basado en Picks)
    total_juegos = df_valid[df_valid['position'] == 'team'].groupby(["league", "patch"]).size().reset_index(name="total_games")
    counts_rol = player_data.groupby(["league", "patch", "position", "champion"]).size().reset_index(name="count")
    counts_rol = counts_rol.merge(total_juegos, on=["league", "patch"])
    counts_rol["presence_rate"] = (counts_rol["count"] / counts_rol["total_games"]) * 100
    
    # Añadir el agregado Global "ALL" por parche y rol
    global_total = df_valid[df_valid['position'] == 'team'].groupby(["patch"]).size().reset_index(name="total_games")
    global_counts = player_data.groupby(["patch", "position", "champion"]).size().reset_index(name="count")
    global_counts = global_counts.merge(global_total, on=["patch"])
    global_counts["presence_rate"] = (global_counts["count"] / global_counts["total_games"]) * 100
    global_counts["league"] = "ALL"
    
    counts_rol = pd.concat([counts_rol, global_counts], ignore_index=True)
    
    top_roles_df = (
        counts_rol
        .sort_values(["league", "patch", "position", "presence_rate"], ascending=[True, True, True, False])
        .groupby(["league", "patch", "position"])
        .head(5)
    )
    top_roles_df.to_csv(out_path / "vis2_4_top_roles.csv", index=False)
    
    print(f"[pipeline] Archivos exportados en {out_path}")

def run_section3_divergence(df: pd.DataFrame, export_path: Path):
    print("--- Ejecutando Sección 3: Divergencia ---")
    out_path = export_path / "section3"
    out_path.mkdir(parents=True, exist_ok=True)
    
    df_eval = draft.evaluate_completeness(df)
    df_valid = df_eval[df_eval['draft_completeness'] == 'Completa'].copy()
    df_valid = df_valid[df_valid['patch'] != '16.11']
    
    regiones_validas = ['LEC', 'LCS', 'LCK', 'LPL', 'EWC', 'FST']
    df_valid = df_valid[df_valid['league'].isin(regiones_validas)]
    
    teams_df, players_df, games_df = draft.build_draft_dataframes(df_valid)
    max_games_per_series = games_df.groupby("series_id")["game"].transform("max")
    games_df["context"] = max_games_per_series.map(lambda x: "Bo1" if x == 1 else "Series")
    
    # Merge basic meta to players and teams so we can filter by them
    teams_df = teams_df.merge(games_df[['gameid', 'context']], on='gameid', how='left')
    players_df = players_df.merge(games_df[['gameid', 'context']], on='gameid', how='left')
    
    bans_df = draft.extract_bans(teams_df)
    bans_df = bans_df.merge(games_df[['gameid', 'context']], on='gameid', how='left')
    
    all_divs = []
    all_heatmap = []
    all_exceptions = []
    patches = [p for p in teams_df['patch'].unique() if pd.notna(p)]
    
    for patch in patches:
        for ctx in ['Bo1', 'Series']:
            p_picks = players_df[(players_df['patch'] == patch) & (players_df['context'] == ctx)]
            p_bans = bans_df[(bans_df['patch'] == patch) & (bans_df['context'] == ctx)]
            p_teams = teams_df[(teams_df['patch'] == patch) & (teams_df['context'] == ctx)]
            
            if p_teams.empty:
                continue
                
            total_games_df = p_teams.groupby("league")["gameid"].nunique().reset_index(name="total_games")
            
            meta_global_df = presence.calcular_meta_global(p_picks, p_bans, total_games_df)
            div_df = divergence.calcular_divergencia(meta_global_df, p_picks, p_bans, min_apariciones=5)
            
            if not div_df.empty:
                div_df['patch'] = patch
                div_df['context'] = ctx
                all_divs.append(div_df)
                
            # 3. Heatmap (Meta Ponderado por Rol)
            meta_roles_df, exceptions_df = presence.calcular_meta_ponderado_por_rol(p_picks, p_bans, total_games_df)
            
            if not meta_roles_df.empty:
                meta_roles_df['patch'] = patch
                meta_roles_df['context'] = ctx
                all_heatmap.append(meta_roles_df)
                
            if not exceptions_df.empty:
                exceptions_df['patch'] = patch
                exceptions_df['context'] = ctx
                all_exceptions.append(exceptions_df)
                
    if all_divs:
        final_div = pd.concat(all_divs, ignore_index=True)
        # Reordenar columnas para que patch y context vayan primero
        cols = ['patch', 'context'] + [c for c in final_div.columns if c not in ['patch', 'context']]
        final_div = final_div[cols]
        final_div = final_div[cols]
        final_div.to_csv(out_path / "vis3_1_divergence.csv", index=False)
        
    if all_heatmap:
        final_hm = pd.concat(all_heatmap, ignore_index=True)
        cols_hm = ['patch', 'context'] + [c for c in final_hm.columns if c not in ['patch', 'context']]
        final_hm[cols_hm].to_csv(out_path / "vis3_2_heatmap.csv", index=False)
        
    if all_exceptions:
        final_ex = pd.concat(all_exceptions, ignore_index=True)
        cols_ex = ['patch', 'context'] + [c for c in final_ex.columns if c not in ['patch', 'context']]
        final_ex[cols_ex].to_csv(out_path / "vis3_3_exceptions.csv", index=False)
        
    print(f"[pipeline] Archivos exportados en {out_path}")

def run_all():
    print("Iniciando Pipeline Unificada V2...")
    data_path = root_path / "data" / "2026_LoL_esports_match_data_from_OraclesElixir.csv"
    export_path = Path(__file__).resolve().parent.parent / "export"
    
    df = loader.load_raw(str(data_path))
    
    run_section1_decoupling(df, export_path)
    run_section2_advanced(df, export_path)
    run_section3_divergence(df, export_path)

if __name__ == "__main__":
    run_all()
