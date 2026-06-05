import sys
from pathlib import Path
import pandas as pd

# Añadir la carpeta raíz al path para poder importar módulos
project_root = Path(__file__).resolve().parents[2]
sys.path.append(str(project_root))

from src.etl import loader, draft

def run_decoupling_pipeline(data_path: str, export_path: str):
    print("[decoupling_pipeline] Iniciando extracción de datos de desvinculación...")
    
    # 1. Cargar y procesar usando la pipeline principal
    df = loader.load_raw(data_path)
    teams_df, players_df, games_df = draft.build_draft_dataframes(df)
    
    max_games_per_series = games_df.groupby("series_id")["game"].transform("max")
    games_df["contexto_formato"] = max_games_per_series.map(
        lambda x: "Contexto_Bo1" if x == 1 else "Contexto_Series"
    )
    
    out_path = Path(export_path) / "decoupling"
    out_path.mkdir(parents=True, exist_ok=True)
    
    # Unir contexto
    team_data = teams_df.merge(games_df[['gameid', 'contexto_formato']], on='gameid', how='left')
    
    # Asegurarnos de que tenemos las columnas necesarias y sin nulos
    team_data = team_data.dropna(subset=['side', 'firstPick', 'game', 'result'])
    team_data['firstPick'] = team_data['firstPick'].astype(int)
    
    # Duplicar dataset para tener el agregado global (ALL)
    team_data_all = team_data.copy()
    team_data_all['contexto_formato'] = 'ALL'
    team_data = pd.concat([team_data, team_data_all], ignore_index=True)
    
    # -----------------------------------------------------------------
    # VISUALIZACIÓN 4.1: Distribución Real (Adopción de nuevas combinaciones)
    # -----------------------------------------------------------------
    dist_df = team_data.groupby(['contexto_formato', 'side', 'firstPick']).size().reset_index(name='games_count')
    # Las partidas totales son la mitad de las filas de equipos
    total_games_ctx = team_data.groupby('contexto_formato')['gameid'].nunique().reset_index(name='total_games')
    dist_df = dist_df.merge(total_games_ctx, on='contexto_formato')
    dist_df['percentage'] = (dist_df['games_count'] / dist_df['total_games']) * 100
    
    dist_out = out_path / "vis4_1_distribution.csv"
    dist_df.to_csv(dist_out, index=False)
    print(f"[decoupling_pipeline] Vis 4.1 (Distribution) exportado: {dist_out}")
    
    # -----------------------------------------------------------------
    # VISUALIZACIÓN 4.2: Efecto Fearless en el First Pick (Winrate por Game)
    # -----------------------------------------------------------------
    fearless_df = team_data.groupby(['contexto_formato', 'game', 'firstPick']).agg(
        total_games=('result', 'count'),
        wins=('result', 'sum')
    ).reset_index()
    
    fearless_df['winrate'] = (fearless_df['wins'] / fearless_df['total_games']) * 100
    
    fearless_out = out_path / "vis4_2_fearless.csv"
    fearless_df.to_csv(fearless_out, index=False)
    print(f"[decoupling_pipeline] Vis 4.2 (Fearless WR) exportado: {fearless_out}")
    
    # -----------------------------------------------------------------
    # VISUALIZACIÓN 4.3: Matriz de Rentabilidad (Winrate por Side x Pick)
    # -----------------------------------------------------------------
    matrix_df = team_data.groupby(['contexto_formato', 'side', 'firstPick']).agg(
        total_games=('result', 'count'),
        wins=('result', 'sum')
    ).reset_index()
    
    matrix_df['winrate'] = (matrix_df['wins'] / matrix_df['total_games']) * 100
    
    matrix_out = out_path / "vis4_3_matrix.csv"
    matrix_df.to_csv(matrix_out, index=False)
    print(f"[decoupling_pipeline] Vis 4.3 (Rentabilidad) exportado: {matrix_out}")

    # -----------------------------------------------------------------
    # VISUALIZACIÓN 4.4: Matriz de Rentabilidad por Game
    # -----------------------------------------------------------------
    matrix_game_df = team_data.groupby(['contexto_formato', 'game', 'side', 'firstPick']).agg(
        total_games=('result', 'count'),
        wins=('result', 'sum')
    ).reset_index()
    
    matrix_game_df['winrate'] = (matrix_game_df['wins'] / matrix_game_df['total_games']) * 100
    
    matrix_game_out = out_path / "vis4_4_matrix_game.csv"
    matrix_game_df.to_csv(matrix_game_out, index=False)
    print(f"[decoupling_pipeline] Vis 4.4 (Matriz por Game) exportado: {matrix_game_out}")
    
    print("[decoupling_pipeline] Finalizado con éxito.")

if __name__ == "__main__":
    DATA_FILE = str(project_root / "data" / "2026_LoL_esports_match_data_from_OraclesElixir.csv")
    EXPORT_DIR = str(project_root / "export_d3")
    run_decoupling_pipeline(DATA_FILE, EXPORT_DIR)
