"""
exporter.py — Bucle de exportación para D3.js.

Responsabilidades:
  - Iterar sobre parches en orden numérico (FIX C-2, D-03)
  - Excluir EWC/FST del análisis de meta (D-08)
  - Exportar meta_global_{patch}_{ctx}.csv y meta_roles_{patch}_{ctx}.csv
  - Exportar también top_global.csv y top_roles.csv (capa de visión global)
"""

import os
import pandas as pd
from pathlib import Path

from .loader import sort_patches
from .presence import calcular_meta_global, calcular_meta_ponderado_por_rol
from .divergence import calcular_divergencia

# ─────────────────────────────────────────────
# Constantes
# ─────────────────────────────────────────────
EXCLUIR_LIGAS_META = ["EWC"]   # Solo EWC (D-08). FST es torneo oficial Riot y
                               # único dato disponible en el parche 16.05.
CARPETA_EXPORTACION = Path("./export_d3/")
CARPETA_DATA = Path("./data/")


# ─────────────────────────────────────────────
# Exportación de la capa analítica (export_d3/)
# ─────────────────────────────────────────────

def exportar_meta_por_parche(
    games_df: pd.DataFrame,
    picks_context: pd.DataFrame,
    bans_context: pd.DataFrame,
    carpeta: Path = CARPETA_EXPORTACION,
    excluir_ligas: list[str] = EXCLUIR_LIGAS_META,
) -> int:
    """
    Genera un par de CSVs (meta_global + meta_roles) por cada
    combinación (parche, contexto_formato), ordenando los parches
    numéricamente (FIX C-2).

    Returns:
        Número de archivos generados.
    """
    os.makedirs(carpeta, exist_ok=True)

    # FIX C-2: sort numérico de parches (D-03)
    parches_unicos = sort_patches(games_df["patch"].dropna().unique())
    contextos_unicos = games_df["contexto_formato"].dropna().unique()

    print(
        f"Iniciando exportación ETL para {len(parches_unicos)} parches "
        f"y {len(contextos_unicos)} contextos..."
    )

    archivos_generados = 0

    for parche in parches_unicos:
        excepciones_parche = []  # Acumula excepciones de todos los contextos del parche
        # Aislamiento general del parche (excluyendo EWC/FST para el meta)
        g_patch = games_df[
            (games_df["patch"] == parche)
            & (~games_df["league"].isin(excluir_ligas))
        ]
        p_patch = picks_context[
            (picks_context["patch"] == parche)
            & (~picks_context["league"].isin(excluir_ligas))
        ]
        b_patch = bans_context[
            (bans_context["patch"] == parche)
            & (~bans_context["league"].isin(excluir_ligas))
        ]

        if g_patch.empty:
            continue

        for contexto in contextos_unicos:
            g_ctx = g_patch[g_patch["contexto_formato"] == contexto]
            p_ctx = p_patch[p_patch["contexto_formato"] == contexto]
            b_ctx = b_patch[b_patch["contexto_formato"] == contexto]

            if g_ctx.empty:
                continue

            # Denominadores por liga (D-02)
            total_games_ctx = (
                g_ctx.groupby("league").size().reset_index(name="total_games")
            )

            # Cálculo de niveles
            meta_global = calcular_meta_global(p_ctx, b_ctx, total_games_ctx)
            meta_roles, exceptions_ctx = calcular_meta_ponderado_por_rol(
                p_ctx, b_ctx, total_games_ctx
            )

            # Saneamiento para JS
            meta_global["presence_rate"] = meta_global["presence_rate"].round(2)
            meta_roles["presence_rate"] = meta_roles["presence_rate"].round(2)
            meta_roles["sample_size"] = meta_roles["sample_size"].round(1)

            # Motor de Divergencia (Nivel 3)
            divergence_df = calcular_divergencia(meta_global, p_ctx, b_ctx)

            # Exportación
            nombre_ctx = contexto.replace("Contexto_", "")
            file_global = carpeta / f"meta_global_{parche}_{nombre_ctx}.csv"
            file_roles = carpeta / f"meta_roles_{parche}_{nombre_ctx}.csv"
            file_div = carpeta / f"divergence_{parche}_{nombre_ctx}.csv"

            meta_global.to_csv(file_global, index=False, encoding="utf-8")
            meta_roles.to_csv(file_roles, index=False, encoding="utf-8")
            divergence_df.to_csv(file_div, index=False, encoding="utf-8")
            archivos_generados += 3

            # Acumular excepciones del parche (todas las del contexto actual)
            if not exceptions_ctx.empty:
                exceptions_ctx["patch"] = parche
                exceptions_ctx["context"] = nombre_ctx
                excepciones_parche.append(exceptions_ctx)

        # Exportar excepciones del parche (agregadas de todos los contextos)
        if excepciones_parche:
            df_exc = pd.concat(excepciones_parche, ignore_index=True)
            file_exc = carpeta / f"exceptions_{parche}.csv"
            df_exc[["patch", "context", "league", "champion",
                    "exception_type", "detail"]].to_csv(
                file_exc, index=False, encoding="utf-8"
            )
            archivos_generados += 1
            print(
                f"  [!] {len(df_exc)} excepción(es) en {parche} → "
                f"{file_exc.name}"
            )

    print(
        f"\n[ÉXITO] Pipeline completada. "
        f"Se generaron {archivos_generados} archivos en '{carpeta}'."
    )
    return archivos_generados


# ─────────────────────────────────────────────
# Exportación de la capa global (data/)
# ─────────────────────────────────────────────

def exportar_top_global(
    picks_df: pd.DataFrame,
    bans_df: pd.DataFrame,
    total_juegos: pd.DataFrame,
    carpeta: Path = CARPETA_DATA,
    top_n: int = 5,
) -> None:
    """
    Genera data/top_global.csv con el Top N de presencia por (liga, parche).
    Incluye todas las ligas (también EWC/FST). Capa de visión global (D-01).
    """
    os.makedirs(carpeta, exist_ok=True)

    picks_unicos = picks_df[["gameid", "league", "patch", "champion"]].drop_duplicates()
    bans_unicos = bans_df[["gameid", "league", "patch", "champion"]].drop_duplicates()

    presencia = pd.concat([picks_unicos, bans_unicos]).drop_duplicates(
        ["gameid", "champion"]
    )

    top_global = (
        presencia.groupby(["league", "patch", "champion"])
        .size()
        .reset_index(name="count")
    )
    top_global = top_global.merge(total_juegos, on=["league", "patch"])
    top_global["presence_rate"] = (
        top_global["count"] / top_global["total_games"]
    ) * 100
    top_global["presence_rate"] = top_global["presence_rate"].round(2)

    top_n_df = (
        top_global
        .sort_values(["league", "patch", "presence_rate"], ascending=[True, True, False])
        .groupby(["league", "patch"])
        .head(top_n)
    )

    cols = ["league", "patch", "champion", "count", "total_games", "presence_rate"]
    top_n_df[cols].to_csv(carpeta / "top_global.csv", index=False, encoding="utf-8")
    print(f"[OK] data/top_global.csv generado ({len(top_n_df)} filas).")


def exportar_top_roles(
    picks_df: pd.DataFrame,
    total_juegos: pd.DataFrame,
    carpeta: Path = CARPETA_DATA,
    top_n: int = 3,
) -> None:
    """
    Genera data/top_roles.csv con el Top N de picks por (liga, parche, posición).
    Solo picks (no bans) porque el rol se asigna al seleccionar. Capa global (D-01).
    """
    os.makedirs(carpeta, exist_ok=True)

    counts_rol = (
        picks_df.groupby(["league", "patch", "position", "champion"])
        .size()
        .reset_index(name="count")
    )
    counts_rol = counts_rol.merge(total_juegos, on=["league", "patch"])
    counts_rol["presence_rate"] = (
        counts_rol["count"] / counts_rol["total_games"]
    ) * 100
    counts_rol["presence_rate"] = counts_rol["presence_rate"].round(2)

    top_n_df = (
        counts_rol
        .sort_values(
            ["league", "patch", "position", "presence_rate"],
            ascending=[True, True, True, False],
        )
        .groupby(["league", "patch", "position"])
        .head(top_n)
    )

    cols = ["league", "patch", "position", "champion", "count", "total_games", "presence_rate"]
    top_n_df[cols].to_csv(carpeta / "top_roles.csv", index=False, encoding="utf-8")
    print(f"[OK] data/top_roles.csv generado ({len(top_n_df)} filas).")
