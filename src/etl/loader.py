"""
loader.py — Carga y validación del CSV fuente.

Responsabilidades:
  - Leer el raw CSV con dtype={'patch': str} (D-03)
  - Filtrar las ligas seleccionadas
  - Validar formato canónico de patch (XX.YY)
  - Proveer sort numérico de parches (D-03)
"""

import re
import pandas as pd
from pathlib import Path

# ─────────────────────────────────────────────
# Constantes
# ─────────────────────────────────────────────
LIGAS_MAJORS = ["LCK", "LEC", "LCS", "LPL", "FST", "EWC"]
PATCH_PATTERN = re.compile(r"^\d+\.\d{2}$")


# ─────────────────────────────────────────────
# Funciones públicas
# ─────────────────────────────────────────────

def load_raw(path: str | Path) -> pd.DataFrame:
    """
    Carga el CSV fuente de OraclesElixir.
    Fuerza patch como string para preservar '16.10' (D-03).
    """
    df = pd.read_csv(path, dtype={"patch": str}, low_memory=False)
    return df


def filter_majors(df: pd.DataFrame, ligas: list[str] = LIGAS_MAJORS) -> pd.DataFrame:
    """Filtra el DataFrame a las ligas de interés."""
    return df[df["league"].isin(ligas)].copy()


def validate_patches(df: pd.DataFrame, col: str = "patch") -> list[str]:
    """
    Valida que todos los valores de patch sigan el formato 'XX.YY'.
    Devuelve lista de valores inválidos (vacía si todo está bien).
    Cubre T-03.
    """
    patches = df[col].dropna().unique()
    invalidos = [p for p in patches if not PATCH_PATTERN.match(str(p))]
    return invalidos


def sort_patches(patches) -> list[str]:
    """
    Ordena parches numéricamente: '16.09' < '16.10' < '16.11'.
    NUNCA usar sorted() por defecto sobre parches (orden lexicográfico
    incorrecto: '16.10' < '16.2'). Ver D-03.
    """
    return sorted(patches, key=lambda p: tuple(int(x) for x in str(p).split(".")))


def load_majors(raw_path: str | Path, cache_path: str | Path | None = None) -> pd.DataFrame:
    """
    Pipeline completo de carga:
      1. Lee el raw CSV
      2. Filtra a ligas majors
      3. Valida patches (lanza ValueError si hay inválidos)
      4. Opcionalmente guarda un CSV filtrado en cache_path

    Args:
        raw_path: Ruta al CSV completo de OraclesElixir.
        cache_path: Si se indica, guarda el DataFrame filtrado aquí
                    (ej. 'data/2026_Game_Majors.csv').

    Returns:
        DataFrame filtrado y validado.
    """
    df = load_raw(raw_path)
    df = filter_majors(df)

    invalidos = validate_patches(df)
    if invalidos:
        raise ValueError(
            f"[loader] Patches con formato inválido detectados: {invalidos}. "
            "Se esperaba el patrón 'XX.YY' (ej. '16.10'). "
            "Revisa el CSV fuente o el dtype={'patch': str} en la carga."
        )

    if cache_path is not None:
        df.to_csv(cache_path, index=False)

    return df
