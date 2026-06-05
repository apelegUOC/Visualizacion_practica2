import pytest
import pandas as pd
from pathlib import Path
import sys

# Añadir root para importar el pipeline final
root_path = Path(__file__).resolve().parent.parent.parent.parent
sys.path.append(str(root_path))

from final_project.src import pipeline

# ---------------------------------------------------------
# TESTS DE LA SECCIÓN 1: DECOUPLING Y ESTRUCTURA
# ---------------------------------------------------------

@pytest.fixture
def mock_df_section1():
    """Mock de un dataset con partidas de Bo1 y BoSeries (Draft Completa)"""
    data = [
        # Bo1 Series (S1)
        {"gameid": "g1", "date": "2026-01-01 12:00", "game": 1, "patch": "16.01", "league": "LEC", "position": "team", "teamname": "T1", "side": "Blue", "firstPick": 1, "result": 1},
        {"gameid": "g1", "date": "2026-01-01 12:00", "game": 1, "patch": "16.01", "league": "LEC", "position": "team", "teamname": "T2", "side": "Red",  "firstPick": 0, "result": 0},
        
        # Bo3 Series (S2)
        {"gameid": "g2", "date": "2026-01-02 12:00", "game": 1, "patch": "16.01", "league": "LCK", "position": "team", "teamname": "T3", "side": "Blue", "firstPick": 1, "result": 0},
        {"gameid": "g2", "date": "2026-01-02 12:00", "game": 1, "patch": "16.01", "league": "LCK", "position": "team", "teamname": "T4", "side": "Red",  "firstPick": 0, "result": 1},
        {"gameid": "g3", "date": "2026-01-02 13:00", "game": 2, "patch": "16.01", "league": "LCK", "position": "team", "teamname": "T3", "side": "Red",  "firstPick": 0, "result": 1},
        {"gameid": "g3", "date": "2026-01-02 13:00", "game": 2, "patch": "16.01", "league": "LCK", "position": "team", "teamname": "T4", "side": "Blue", "firstPick": 1, "result": 0},
    ]
    
    # Rellenar con los campos mínimos de completitud (para que pase evaluate_completeness y extract_draft_info)
    for row in data:
        row["participantid"] = 100 if row["position"] == "team" else 1
        row["champion"] = "Annie"
        for i in range(1, 6):
            row[f"ban{i}"] = "Ashe"
            row[f"pick{i}"] = "Annie"
        row["split"] = "Spring"
        row["playoffs"] = 0
        row["playername"] = "Faker"
        row["playerid"] = "p1"
        row["teamid"] = "t1"
        row["gamelength"] = 1800
    
    return pd.DataFrame(data)

def test_run_section1_decoupling_creates_files(mock_df_section1, tmp_path):
    """Verifica que el motor 1 exporta los 4 CSVs esperados con los contextos correctos"""
    pipeline.run_section1_decoupling(mock_df_section1, tmp_path)
    
    out_dir = tmp_path / "section1"
    assert out_dir.exists()
    
    # 1. Comprobar que se generan todos los CSVs
    files = ["vis1_1_distribution.csv", "vis1_2_fearless.csv", "vis1_3_matrix.csv", "vis1_4_matrix_game.csv"]
    for f in files:
        assert (out_dir / f).exists(), f"El archivo {f} no se generó."
        
    # 2. Comprobar que existe la dimensión 'Contexto_Formato' en el CSV exportado
    df_dist = pd.read_csv(out_dir / "vis1_1_distribution.csv")
    assert 'contexto_formato' in df_dist.columns
    
    # En nuestro mock, T1 vs T2 es Bo1 (Game max 1) y T3 vs T4 es Bo3 (Game max 2).
    # Deberíamos tener filas para Contexto_Bo1, Contexto_Series y ALL
    contextos_esperados = {"Contexto_Bo1", "Contexto_Series", "ALL"}
    contextos_reales = set(df_dist['contexto_formato'].unique())
    assert contextos_esperados.issubset(contextos_reales), f"Faltan contextos: {contextos_reales}"
