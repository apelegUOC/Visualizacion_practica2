import pandas as pd
import numpy as np
import sys
from pathlib import Path
sys.path.append(str(Path(__file__).parent))

import loader
import draft

def run_advanced_pipeline(data_path: str, output_dir: str):
    print("[advanced_pipeline] Iniciando extracción de métricas avanzadas...")
    
    # 1. Cargar datos
    # Usamos la versión de la caché que ya tiene Ligas Majors y patch en str
    df = loader.load_raw(data_path)
    
    # Asegurar tipos numéricos
    df['gamelength'] = pd.to_numeric(df['gamelength'], errors='coerce')
    df['ckpm'] = pd.to_numeric(df['ckpm'], errors='coerce')
    df['golddiffat15'] = pd.to_numeric(df['golddiffat15'], errors='coerce')
    df['result'] = pd.to_numeric(df['result'], errors='coerce')

    # Filtrar solo partidas completas como en draft.py para evitar ruido
    df_eval = draft.evaluate_completeness(df)
    df_valid = df_eval[df_eval['draft_completeness'] == 'Completa'].copy()
    
    # Descartar parche 16.11 por falta de datos representativos
    df_valid = df_valid[df_valid['patch'] != '16.11']

    # Preparamos directorios
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    # -----------------------------------------------------------------
    # VISUALIZACIÓN 1: Ritmo de Juego (Duración vs CKPM por Partida)
    # -----------------------------------------------------------------
    team_data = df_valid[df_valid['position'] == 'team'].copy()
    
    # Ya no agrupamos por equipo, exportamos las partidas individuales para ver la varianza
    vis1_df = team_data[['gameid', 'patch', 'league', 'teamname', 'gamelength', 'ckpm']].copy()
    vis1_df['gamelength'] = vis1_df['gamelength'] / 60.0
    vis1_df = vis1_df.dropna(subset=['gamelength', 'ckpm'])
    
    # Exportar
    vis1_out = out_path / "vis1_rhythm.csv"
    vis1_df.to_csv(vis1_out, index=False)
    print(f"[advanced_pipeline] Vis 1 exportado: {vis1_out}")

    # -----------------------------------------------------------------
    # VISUALIZACIÓN 2: Snowball WR por Parche y Liga
    # -----------------------------------------------------------------
    snowball_data = df_valid[(df_valid['position'] == 'team') & 
                             (df_valid['golddiffat15'] >= 1500) &
                             (df_valid['league'] != 'FST')].copy()
    
    vis2_df = snowball_data.groupby(['patch', 'league']).agg(
        total_snowball_games=('result', 'count'),
        wins=('result', 'sum')
    ).reset_index()
    
    vis2_df['winrate_percent'] = (vis2_df['wins'] / vis2_df['total_snowball_games']) * 100
    
    vis2_out = out_path / "vis2_snowball_evolution.csv"
    vis2_df.to_csv(vis2_out, index=False)
    print(f"[advanced_pipeline] Vis 2 (Snowball Evolution) exportado: {vis2_out}")

    # -----------------------------------------------------------------
    # VISUALIZACIÓN 3: Evolución de Prioridad Dinámica (Bump Chart)
    # -----------------------------------------------------------------
    player_data = df_valid[df_valid['position'] != 'team'].copy()
    bans = draft.extract_bans(team_data)
    
    games_per_patch = df_valid.groupby('patch')['gameid'].nunique().reset_index(name='patch_games')
    
    # 1. Presencia de TODOS los campeones por parche
    patch_picks = player_data.groupby(['patch', 'champion'])['gameid'].nunique().reset_index(name='picks')
    patch_bans = bans.groupby(['patch', 'champion'])['gameid'].nunique().reset_index(name='bans')
    
    patch_pres = pd.merge(patch_picks, patch_bans, on=['patch', 'champion'], how='outer').fillna(0)
    patch_pres['presence'] = patch_pres['picks'] + patch_pres['bans']
    
    # Crear malla completa de parches x TODOS los campeones
    all_patches = df_valid['patch'].unique()
    all_champions = pd.concat([player_data['champion'], bans['champion']]).dropna().unique()
    idx = pd.MultiIndex.from_product([all_patches, all_champions], names=['patch', 'champion'])
    patch_pres = patch_pres.set_index(['patch', 'champion']).reindex(idx).fillna(0).reset_index()
    
    vis3_df = pd.merge(patch_pres, games_per_patch, on='patch')
    vis3_df['presence_rate'] = (vis3_df['presence'] / vis3_df['patch_games']) * 100
    
    # Ranking de TODOS los campeones en cada parche
    vis3_df['rank'] = vis3_df.groupby('patch')['presence_rate'].rank(ascending=False, method='first')
    
    # 2. Filtrar solo a los que alguna vez pisaron el Top 15
    top_ever = vis3_df[vis3_df['rank'] <= 15]['champion'].unique()
    vis3_df = vis3_df[vis3_df['champion'].isin(top_ever)]
    
    vis3_out = out_path / "vis3_priority.csv"
    vis3_df[['patch', 'champion', 'presence_rate', 'rank']].sort_values(['patch', 'rank']).to_csv(vis3_out, index=False)
    print(f"[advanced_pipeline] Vis 3 (Priority) exportado: {vis3_out}")
    
    print("[advanced_pipeline] Finalizado con éxito.")

if __name__ == "__main__":
    # Ajusta estas rutas según tu estructura de carpetas si lo ejecutas directamente
    DATA_FILE = "data/2026_Game_Majors.csv"
    EXPORT_DIR = "export_d3/advanced"
    
    run_advanced_pipeline(DATA_FILE, EXPORT_DIR)
