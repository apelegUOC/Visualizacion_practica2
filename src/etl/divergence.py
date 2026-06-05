"""
divergence.py — Motor de cálculo de Tiers de Divergencia (Nivel 3).

Responsabilidad:
  - Calcular la desviación máxima entre la región que más juega a un campeón
    y la que menos, para catalogarlos en Tiers (Crítica, Pool, Unificado).
  - Calcular métricas secundarias de perfil táctico (Flex Rate, Pick/Ban Ratio).

Reglas (D-02, D-05-v2, MultiIndex):
  - Solo evaluar campeones con min_apariciones globales para evitar ruido (One-Tricks).
  - Asegurar el cruce con el espacio completo de ligas activas del parche
    para computar presencia=0.0 si una liga no lo juega.
"""

import pandas as pd
import numpy as np

def calcular_divergencia(
    meta_global_df: pd.DataFrame,
    picks_df: pd.DataFrame,
    bans_df: pd.DataFrame,
    min_apariciones: int = 5
) -> pd.DataFrame:
    """
    Calcula los Tiers de divergencia comparando el meta_global de cada liga.

    Args:
        meta_global_df: DataFrame con el Nivel 1 calculado
                        (league, champion, sample_size, total_games, presence_rate).
        picks_df: DataFrame bruto de picks para calcular Flex Rate y Ratios.
        bans_df: DataFrame bruto de bans para calcular Ratios.
        min_apariciones: Threshold absoluto a nivel mundial para ser evaluado.

    Returns:
        DataFrame con el Top 10 métricas de divergencia por campeón.
    """
    if meta_global_df.empty:
        return pd.DataFrame(columns=[
            "champion", "global_presence", "max_region", "max_presence",
            "min_region", "min_presence", "delta_presence", "divergence_tier",
            "flex_rate", "pick_ban_ratio"
        ])

    # 1. Definir ligas activas en este DataFrame y Partidas Totales Mundiales
    ligas_activas = meta_global_df["league"].unique().tolist()
    total_games_global = meta_global_df.drop_duplicates("league")["total_games"].sum()

    # 2. Computar presencia global absoluta y filtrar por min_apariciones
    champs_sum = meta_global_df.groupby("champion")["sample_size"].sum().reset_index()
    valid_champs_df = champs_sum[champs_sum["sample_size"] >= min_apariciones].copy()
    
    if valid_champs_df.empty:
        # Si ningún campeón llega al mínimo, retorna vacío
        return pd.DataFrame(columns=[
            "champion", "global_presence", "max_region", "max_presence",
            "min_region", "min_presence", "delta_presence", "divergence_tier",
            "flex_rate", "pick_ban_ratio"
        ])

    valid_champs_df["global_presence"] = (valid_champs_df["sample_size"] / total_games_global) * 100
    champs = valid_champs_df["champion"].tolist()

    # 3. Construir espacio matricial completo (champion x league)
    idx = pd.MultiIndex.from_product([champs, ligas_activas], names=["champion", "league"])
    base_df = pd.DataFrame(index=idx).reset_index()

    # Cruzar para rellenar huecos (ligas donde el champ tiene 0%)
    merged = base_df.merge(
        meta_global_df[["champion", "league", "presence_rate"]], 
        on=["champion", "league"], 
        how="left"
    ).fillna(0.0)

    # 4. Encontrar los deltas de Presencia
    divergence_rows = []
    for champ in champs:
        sub = merged[merged["champion"] == champ]
        
        # Ojo: idxmax/idxmin devuelve el primer índice en caso de empate.
        max_idx = sub["presence_rate"].idxmax()
        min_idx = sub["presence_rate"].idxmin()
        
        max_row = sub.loc[max_idx]
        min_row = sub.loc[min_idx]
        
        delta = max_row["presence_rate"] - min_row["presence_rate"]
        
        if delta > 40:
            tier = "Tier 1: Crítica"
        elif delta > 20:
            tier = "Tier 2: Pool"
        else:
            tier = "Tier 3: Unificada"
            
        divergence_rows.append({
            "champion": champ,
            "max_region": max_row["league"],
            "max_presence": max_row["presence_rate"],
            "min_region": min_row["league"],
            "min_presence": min_row["presence_rate"],
            "delta_presence": delta,
            "divergence_tier": tier
        })
        
    div_df = pd.DataFrame(divergence_rows)
    
    # 5. Calcular métricas regionales
    # Necesitamos total de juegos por liga para el pick rate
    total_games_per_league = meta_global_df.drop_duplicates("league")[["league", "total_games"]]
    
    metrics_rows = []
    for row in divergence_rows:
        champ = row["champion"]
        for prefix, region in [("min", row["min_region"]), ("max", row["max_region"])]:
            p_picks = picks_df[(picks_df["champion"] == champ) & (picks_df["league"] == region)]
            p_bans = bans_df[(bans_df["champion"] == champ) & (bans_df["league"] == region)]
            
            picks = len(p_picks)
            bans = len(p_bans)
            
            tg_row = total_games_per_league[total_games_per_league["league"] == region]
            tg = tg_row["total_games"].iloc[0] if not tg_row.empty else 1
            
            pick_rate = (picks / tg) * 100
            
            pb_ratio = picks if bans == 0 else picks / bans
            
            if picks > 0:
                pos_counts = p_picks["position"].value_counts()
                max_pos_picks = pos_counts.iloc[0] if not pos_counts.empty else 0
                flex_rate = ((picks - max_pos_picks) / picks) * 100
            else:
                flex_rate = 0.0
                
            row[f"{prefix}_flex_rate"] = round(flex_rate, 2)
            row[f"{prefix}_pick_ban_ratio"] = round(pb_ratio, 2)
            row[f"{prefix}_pick_rate"] = round(pick_rate, 2)
            
        metrics_rows.append(row)
        
    final_df = pd.DataFrame(metrics_rows)
    final_df = valid_champs_df[["champion", "global_presence"]].merge(final_df, on="champion")
    
    # Ordenar por mayor divergencia
    final_df = final_df.sort_values("delta_presence", ascending=False)
    
    # Redondear decimales para exportar limpio
    final_df["global_presence"] = final_df["global_presence"].round(2)
    final_df["max_presence"] = final_df["max_presence"].round(2)
    final_df["min_presence"] = final_df["min_presence"].round(2)
    final_df["delta_presence"] = final_df["delta_presence"].round(2)

    cols = [
        "champion", "global_presence", "max_region", "max_presence",
        "min_region", "min_presence", "delta_presence", "divergence_tier",
        "min_flex_rate", "max_flex_rate", "min_pick_ban_ratio", "max_pick_ban_ratio",
        "min_pick_rate", "max_pick_rate"
    ]
    
    return final_df[cols]
