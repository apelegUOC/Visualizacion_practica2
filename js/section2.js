// js/section2.js

class Section2 {
    constructor() {
        this.dataTop5 = [];
        this.dataSnowball = [];
        this.dataBump = [];
        this.dataRoles = [];
        this.geoData = null;
        
        this.tooltip = d3.select("#tooltip");
        this.okabeIto = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#999999'];
        
        this.state = {
            allPatches: [],
            currentPatchIndex: 0,
            selectedRegions: new Set(),
            currentRole: 'top',
            bumpTop: 10,
            showComparison: false,
            geoCoords: {
                'LCS':  [-100.0, 40.0], 'LEC':  [15.0,  50.0],  'LPL': [115.0, 35.0],
                'LCK':  [127.9,  36.5], 'CBLOL':[-50.0, -15.0], 'LLA': [-100.0, 20.0],
                'PCS':  [121.0,  23.5], 'VCS':  [105.8, 21.0],  'LJL': [139.6, 35.6],
                'MSI':  [0,     -20],   'EWC':  [45.0,  24.0],  'WDS': [-20,  -20],
                'FST':  [20,    -20]
            }
        };

        this.projection = d3.geoMercator().scale(95).translate([350, 220]); // Placeholder, se actualiza en init()
        this.path = d3.geoPath().projection(this.projection);
    }

    rowConverter(d) {
        for (let k in d) {
            if (!isNaN(+d[k]) && k !== 'patch' && k !== 'champion' && k !== 'league' && k !== 'position') {
                d[k] = +d[k];
            }
        }
        return d;
    }

    patchSort(a, b) {
        const pa = a.split('.').map(Number);
        const pb = b.split('.').map(Number);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const d = (pa[i] || 0) - (pb[i] || 0);
            if (d !== 0) return d;
        }
        return 0;
    }

    getIconUrl(champName) {
        const safe = champName.replace(/'/g, '').replace(/ /g, '_').replace(/\./g, '');
        return `../champion_icons/${safe}.png`; // Usamos la misma ruta relativa que en el original
    }

    init() {
        this.svgMap = d3.select("#map-container");
        this.svgMap.selectAll("*").remove(); // Limpiar si ya existía
        
        // Configurar viewBox para responsividad sin depender del DOM renderizado
        this.svgMap.attr("viewBox", "0 0 700 320").attr("preserveAspectRatio", "xMidYMid meet");
        
        // Centrado absoluto respecto al viewBox
        this.projection = d3.geoMercator().scale(90).translate([350, 190]);
        this.path = d3.geoPath().projection(this.projection);
        
        this.mapLayer = this.svgMap.append("g");
        this.nodeLayer = this.svgMap.append("g");

        Promise.all([
            d3.csv("../data/top_global.csv", d => this.rowConverter(d)),
            d3.csv("../data/top_roles.csv", d => this.rowConverter(d)),
            d3.csv("export/section2/vis2_3_bump.csv", d => this.rowConverter(d)),
            d3.json("https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json") // Mismo TopoJSON del original
        ]).then(files => {
            [this.dataTop5, this.dataRoles, this.dataBump, this.worldData] = files;
            
            this.state.allPatches = [...new Set(this.dataTop5.map(d => String(d.patch)))].sort((a,b) => this.patchSort(a,b));
            let p1610Idx = this.state.allPatches.indexOf("16.10");
            this.state.currentPatchIndex = p1610Idx !== -1 ? p1610Idx : (this.state.allPatches.length - 1);

            // Dibujar fondo del mapa
            this.mapLayer.selectAll("path")
                .data(topojson.feature(this.worldData, this.worldData.objects.countries).features)
                .enter().append("path")
                .attr("class", "land")
                .attr("d", this.path);

            this.setupControls();
            
            // Listeners globales
            document.addEventListener('themeChanged', () => {
                this.renderAll();
            });
            
            // Trigger inicial
            this.renderAll();
        }).catch(e => {
            console.error("Error al inicializar la Sección 2:", e);
        });
    }

    setupControls() {
        const slider = d3.select("#patch-slider");
        slider.attr("max", this.state.allPatches.length - 1)
              .property("value", this.state.currentPatchIndex);

        slider.on("input", (e) => {
            this.state.currentPatchIndex = +e.target.value;
            this.renderAll();
        });
        
        d3.select("#show-comparison").on("change", (e) => {
            this.state.showComparison = e.target.checked;
            this.renderAll();
        });

        d3.select("#clear-regions-btn").on("click", () => {
            this.state.selectedRegions.clear();
            this.renderAll();
        });

        d3.selectAll("#section2 .tab-card").on("click", (event) => {
            const currentTarget = event.currentTarget;
            d3.selectAll("#section2 .tab-card").classed("active", false);
            d3.select(currentTarget).classed("active", true);
            this.state.currentRole = d3.select(currentTarget).attr("data-role");
            this.renderAll(); // Rerenderiza las partes de role
        });

        // Toggle Bump Chart
        document.querySelectorAll("input[name='topToggle']").forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.state.bumpTop = +e.target.value;
                this.updateBumpChart(this.dataBump);
            });
        });
    }

    getChartStroke() { return getComputedStyle(document.body).getPropertyValue('--chart-stroke').trim() || '#f7f3ed'; }
    getTextColor() { return getComputedStyle(document.body).getPropertyValue('--text-color').trim() || '#333'; }
    getBorderColor() { return getComputedStyle(document.body).getPropertyValue('--border-color').trim() || '#ccc'; }

    renderAll() {
        if (this.state.allPatches.length === 0) return;

        const currentPatch = String(this.state.allPatches[this.state.currentPatchIndex]);
        d3.select("#patch-display").text(`Parche: ${currentPatch}`);

        // Update Map and Checkboxes
        const activeInPatch = new Set(this.dataTop5.filter(d => String(d.patch) === currentPatch).map(d => d.league));
        const allLeagues = [...new Set(this.dataTop5.map(d => d.league))].sort();

        // Nombres descriptivos para las ligas
        const leagueNames = {
            'EWC': 'EWC (Torneo Int.)',
            'FST': 'FST (Torneo Int. 16.05)',
            'LCK': 'LCK (Corea)',
            'LCS': 'LCS (Norteamérica)',
            'LEC': 'LEC (Europa)',
            'LPL': 'LPL (China)',
            'CBLOL': 'CBLOL (Brasil)',
            'LLA': 'LLA (Latam)',
            'PCS': 'PCS (Asia Pacífico)',
            'VCS': 'VCS (Vietnam)',
            'LJL': 'LJL (Japón)',
            'MSI': 'MSI (Torneo Int.)',
            'WDS': 'WDS (Torneo Int.)'
        };

        // Init checkboxes if not done
        if (d3.select("#region-checkboxes").selectAll("label").empty()) {
            const cbContainer = d3.select("#region-checkboxes");
            allLeagues.forEach(league => {
                const label = cbContainer.append("label")
                    .attr("class", "region-cb-label")
                    .attr("id", `cb-label-${league.replace(/\s+/g, '-')}`)
                    .style("display", "flex").style("align-items", "center").style("gap", "5px").style("cursor", "pointer");
                label.append("input")
                    .attr("type", "checkbox")
                    .attr("value", league)
                    .on("change", () => {
                        if (this.state.selectedRegions.has(league)) this.state.selectedRegions.delete(league);
                        else this.state.selectedRegions.add(league);
                        this.renderAll();
                    });
                label.append("span").text(leagueNames[league] || league).style("color", "var(--text-color)");
            });
        }

        // Init map nodes if not done
        if (this.nodeLayer.selectAll("g").empty()) {
            let unknownOffset = 0;
            const nodesData = allLeagues.map(league => {
                let coords = this.state.geoCoords[league] ? this.projection(this.state.geoCoords[league]) : [40, 50 + (unknownOffset++ * 30)];
                return { id: league, x: coords[0], y: coords[1] };
            });

            const nodes = this.nodeLayer.selectAll("g")
                .data(nodesData)
                .enter().append("g")
                .attr("class", "node")
                .attr("id", d => `node-${d.id.replace(/\s+/g, '-')}`)
                .attr("transform", d => `translate(${d.x}, ${d.y})`)
                .style("cursor", "pointer")
                .on("click", (event, d) => {
                    if (d3.select(event.currentTarget).classed("inactive")) return;
                    if (this.state.selectedRegions.has(d.id)) this.state.selectedRegions.delete(d.id);
                    else this.state.selectedRegions.add(d.id);
                    this.renderAll();
                });

            nodes.append("circle").attr("r", 14).attr("fill", "var(--color-primary)").attr("stroke", "var(--bg-color)").attr("stroke-width", 2);
            nodes.append("text").text(d => d.id).attr("fill", "#fff").attr("font-size", "10px").attr("font-weight", "bold").attr("text-anchor", "middle").attr("dominant-baseline", "central");
        }

        // Update Nodes visual state
        const self = this;
        this.nodeLayer.selectAll(".node").each(function(d) {
            const isActive = activeInPatch.has(d.id);
            const isSelected = self.state.selectedRegions.has(d.id);
            
            d3.select(this)
                .classed("active", isActive)
                .classed("inactive", !isActive)
                .classed("selected", isActive && isSelected)
                .style("opacity", isActive ? (isSelected ? 1 : 0.8) : 0.3);
            
            d3.select(this).select("circle")
                .attr("fill", isSelected ? "var(--color-sel, #f1c40f)" : "var(--color-primary, #3498db)")
                .attr("stroke", isSelected ? "#fff" : "var(--bg-color)");
                
            // Auto-deselect if inactive
            if (!isActive && isSelected) {
                self.state.selectedRegions.delete(d.id);
                d3.select(this).classed("selected", false).style("opacity", 0.3).select("circle").attr("fill", "var(--color-primary)");
            }
        });

        // Update Checkboxes visual state
        d3.selectAll("#region-checkboxes .region-cb-label").each(function() {
            const label = d3.select(this);
            const cb = label.select("input");
            if (cb.empty()) return;
            const league = cb.attr("value");
            if (!league) return;
            
            const isActive = activeInPatch.has(league);
            const isSelected = self.state.selectedRegions.has(league);
            
            label.style("opacity", isActive ? 1 : 0.4);
            cb.property("checked", isSelected);
            cb.property("disabled", !isActive);
        });

        // Dashboard Data Aggregation
        const isGlobal = this.state.selectedRegions.size === 0;
        d3.select("#scope-title").text(isGlobal ? `Vista Global: Todas las regiones del parche` : `Filtrado por: ${Array.from(this.state.selectedRegions).join(', ')}`);
        d3.select("#global-chart-title").text(isGlobal ? "Top 5 Global" : "Top 5 Selección");
        d3.select("#roles-chart-title").text(isGlobal ? "Top 5 por Rol" : "Top 5 por Rol (Selección)");

        const rawGlobalFull = this.dataTop5.filter(d => String(d.patch) === currentPatch);
        const rawRolesFull = this.dataRoles.filter(d => String(d.patch) === currentPatch);

        const rawGlobal = isGlobal ? rawGlobalFull : rawGlobalFull.filter(d => this.state.selectedRegions.has(d.league));
        const rawRoles = isGlobal ? rawRolesFull : rawRolesFull.filter(d => this.state.selectedRegions.has(d.league));

        const aggGlobal = this.aggregateData(rawGlobal);
        const aggRoles = this.aggregateRolesData(rawRoles);
        
        let aggGlobalRef = null;
        let aggRolesRef = null;
        if (this.state.showComparison && !isGlobal) {
            aggGlobalRef = this.aggregateData(rawGlobalFull);
            aggRolesRef = this.aggregateRolesData(rawRolesFull);
        }

        this.renderBulletChart(aggGlobal, aggGlobalRef, "#chart-global", 400);

        const rolDataSel = aggRoles.filter(d => d.position === this.state.currentRole).slice(0, 5);
        const rolDataRef = aggRolesRef ? aggRolesRef.filter(d => d.position === this.state.currentRole).slice(0, 5) : null;
        this.renderBulletChart(rolDataSel, rolDataRef, "#chart-roles", 300);

        // Update Small Multiples
        const roles = ["top", "jng", "mid", "bot", "sup"];
        roles.forEach(role => {
            const top3Sel = aggRoles.filter(d => d.position === role).slice(0, 3);
            const containerSel = d3.select(`#icons-${role}-sel`);
            containerSel.selectAll("*").remove();
            top3Sel.forEach(d => {
                containerSel.append("img").attr("src", this.getIconUrl(d.champion)).attr("title", d.champion).style("width", "20px").style("height", "20px").attr("onerror", "this.style.display='none'");
            });

            const containerRef = d3.select(`#icons-${role}-ref`);
            if (this.state.showComparison && !isGlobal) {
                const top3Ref = aggRolesRef.filter(d => d.position === role).slice(0, 3);
                containerRef.style("display", "flex");
                containerRef.selectAll("*").remove();
                top3Ref.forEach(d => {
                    containerRef.append("img").attr("src", this.getIconUrl(d.champion)).attr("title", d.champion).style("width", "20px").style("height", "20px").attr("onerror", "this.style.display='none'");
                });
            } else {
                containerRef.style("display", "none");
            }
        });

        // -----------------------------------------------------------------
        // Gráficos Evolutivos (Bump)
        // -----------------------------------------------------------------
        this.updateBumpChart(this.dataBump, currentPatch);
    }

    aggregateData(rawData) {
        const uniqueLeagues = [...new Set(rawData.map(d => d.league))];
        let aggregateTotalGames = 0;
        uniqueLeagues.forEach(l => {
            const games = d3.max(rawData.filter(d => d.league === l), d => d.total_games) || 0;
            aggregateTotalGames += games;
        });

        return Array.from(d3.rollup(rawData, v => d3.sum(v, d => d.count), d => d.champion), ([champion, count]) => ({
            champion,
            presence_rate: aggregateTotalGames > 0 ? (count / aggregateTotalGames) * 100 : 0
        })).sort((a, b) => b.presence_rate - a.presence_rate).slice(0, 5);
    }

    aggregateRolesData(rawData) {
        const uniqueLeagues = [...new Set(rawData.map(d => d.league))];
        let aggregateTotalGames = 0;
        uniqueLeagues.forEach(l => {
            const games = d3.max(rawData.filter(d => d.league === l), d => d.total_games) || 0;
            aggregateTotalGames += games;
        });

        const rolesObj = {};
        rawData.forEach(d => {
            if (!rolesObj[d.position]) rolesObj[d.position] = {};
            if (!rolesObj[d.position][d.champion]) rolesObj[d.position][d.champion] = 0;
            rolesObj[d.position][d.champion] += d.count;
        });

        let aggRoles = [];
        for (const [pos, champs] of Object.entries(rolesObj)) {
            const arr = Object.entries(champs).map(([champion, count]) => ({
                position: pos,
                champion: champion,
                presence_rate: aggregateTotalGames > 0 ? (count / aggregateTotalGames) * 100 : 0
            })).sort((a, b) => b.presence_rate - a.presence_rate).slice(0, 5);
            aggRoles = aggRoles.concat(arr);
        }
        return aggRoles;
    }

    renderBulletChart(dataSel, dataRef, targetSelector, baseHeight) {
        const svg = d3.select(targetSelector);
        svg.selectAll("*").remove();

        if (dataSel.length === 0) {
            svg.append("text").attr("x", 20).attr("y", 20).attr("fill", "var(--text-muted, #777)").text("Sin datos registrados.");
            return;
        }

        const margin = {top: 10, right: 50, bottom: 20, left: 110},
              width = 450 - margin.left - margin.right,
              height = baseHeight - margin.top - margin.bottom;

        const x = d3.scaleLinear().domain([0, 100]).range([0, width]);
        
        const numRanks = Math.max(dataSel.length, dataRef ? dataRef.length : 0);
        const ranks = Array.from({length: numRanks}, (_, i) => i);
        const y0 = d3.scaleBand().domain(ranks).range([0, height]).padding(0.2);
        const y1 = d3.scaleBand().domain(["sel", "ref"]).range([0, y0.bandwidth()]).padding(0.1);

        const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

        const computedStyle = getComputedStyle(document.body);
        const colorSel = computedStyle.getPropertyValue('--color-sel').trim() || '#f1c40f'; // Color original (amarillo)
        const colorRef = computedStyle.getPropertyValue('--color-ref').trim() || '#e67e22';

        ranks.forEach(i => {
            const group = g.append("g").attr("transform", `translate(0,${y0(i)})`);
            
            group.append("text")
                .attr("x", -85)
                .attr("y", y0.bandwidth() / 2)
                .attr("dominant-baseline", "central")
                .attr("text-anchor", "middle")
                .attr("fill", this.getTextColor())
                .style("font-family", "monospace")
                .text(`#${i + 1}`);

            const selItem = dataSel[i];
            if (selItem) {
                const ySel = dataRef ? y1("sel") : 0;
                const hSel = dataRef ? y1.bandwidth() : y0.bandwidth();

                group.append("rect")
                    .attr("fill", colorSel)
                    .attr("y", ySel).attr("height", hSel)
                    .attr("x", 0).attr("width", x(selItem.presence_rate));

                group.append("image")
                    .attr("href", this.getIconUrl(selItem.champion))
                    .attr("x", -55)
                    .attr("y", ySel + (hSel - 24) / 2)
                    .attr("width", 24).attr("height", 24)
                    .attr("onerror", "this.style.display='none'");

                group.append("text")
                    .attr("y", ySel + hSel / 2)
                    .attr("x", x(selItem.presence_rate) + 6)
                    .attr("dominant-baseline", "central")
                    .attr("fill", this.getTextColor())
                    .style("font-family", "monospace")
                    .style("font-size", "12px")
                    .text(selItem.presence_rate.toFixed(1) + "%");
            }

            if (dataRef) {
                const refItem = dataRef[i];
                if (refItem) {
                    const yRef = y1("ref");
                    const hRef = y1.bandwidth();

                    group.append("rect")
                        .attr("fill", colorRef)
                        .attr("y", yRef).attr("height", hRef)
                        .attr("x", 0).attr("width", x(refItem.presence_rate));

                    group.append("image")
                        .attr("href", this.getIconUrl(refItem.champion))
                        .attr("x", -55)
                        .attr("y", yRef + (hRef - 24) / 2)
                        .attr("width", 24).attr("height", 24)
                        .attr("onerror", "this.style.display='none'");

                    group.append("text")
                        .attr("y", yRef + hRef / 2)
                        .attr("x", x(refItem.presence_rate) + 6)
                        .attr("dominant-baseline", "central")
                        .attr("fill", this.getTextColor())
                        .style("font-family", "monospace")
                        .style("font-size", "12px")
                        .text(refItem.presence_rate.toFixed(1) + "%");
                }
            }
            
            if (i < numRanks - 1) {
                g.append("line")
                    .attr("x1", -90).attr("x2", width)
                    .attr("y1", y0(i) + y0.bandwidth() + (y0.paddingOuter() * y0.step()))
                    .attr("y2", y0(i) + y0.bandwidth() + (y0.paddingOuter() * y0.step()))
                    .attr("stroke", this.getBorderColor())
                    .attr("stroke-width", 1)
                    .style("opacity", 0.5);
            }
        });
    }



    // -----------------------------------------------------------------
    // VIS 2.3: BUMP CHART (TOP 10/15)
    // -----------------------------------------------------------------
    updateBumpChart(data, currentPatch) {
        d3.select("#bump-chart").selectAll("*").remove();
        if (data.length === 0) return;

        const margin = { top: 20, right: 80, bottom: 40, left: 60 };
        const width = 800 - margin.left - margin.right;
        const height = 400 - margin.top - margin.bottom;

        const svg = d3.select("#bump-chart").append("svg")
            .attr("width", "100%")
            .attr("height", height + margin.top + margin.bottom)
            .attr("viewBox", `0 0 ${width + margin.left + margin.right} ${height + margin.top + margin.bottom}`)
            .append("g").attr("transform", `translate(${margin.left},${margin.top})`);
            
        svg.append("defs").append("clipPath")
            .attr("id", "bump-clip")
            .append("circle")
            .attr("r", 12)
            .attr("cx", 0)
            .attr("cy", 0);

        let patches = [...new Set(data.map(d => String(d.patch)))].sort((a,b) => this.patchSort(a,b));

        const x = d3.scalePoint().domain(patches).range([0, width]).padding(0.5);
        
        const maxRank = this.state.bumpTop;
        const fallRank = maxRank + 1;
        const y = d3.scaleLinear().domain([1, fallRank]).range([0, height]);

        svg.append("g").attr("class", "axis").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x));
        svg.append("g").attr("class", "axis").call(d3.axisLeft(y).tickValues(d3.range(1, maxRank + 1)).tickFormat(d => d));
        
        svg.append("g").attr("class", "axis no-domain")
           .call(d3.axisLeft(y).tickSize(-width).tickFormat("")).selectAll("line").attr("stroke-dasharray", "2,2").attr("opacity", 0.1);

        patches.forEach(p => {
            const isSelected = p === currentPatch;
            svg.append("line")
                .attr("x1", x(p)).attr("x2", x(p))
                .attr("y1", 0).attr("y2", height)
                .attr("stroke", isSelected ? this.getTextColor() : "none")
                .attr("stroke-width", isSelected ? 20 : 0)
                .attr("opacity", isSelected ? 0.05 : 0);
        });

        const grouped = d3.group(data, d => d.champion);
        const color = d3.scaleOrdinal(this.okabeIto).domain(Array.from(grouped.keys()));

        const line = d3.line()
            .x(d => x(String(d.patch)))
            .y(d => d.rank <= maxRank ? y(d.rank) : y(fallRank))
            .curve(d3.curveMonotoneX);

        const strokeColor = this.getChartStroke();
        const tooltip = this.tooltip;

        Array.from(grouped.entries()).forEach(([champion, values]) => {
            values.sort((a,b) => this.patchSort(String(a.patch), String(b.patch)));

            // Rellenar parches faltantes
            const fullValues = [];
            patches.forEach(p => {
                let match = values.find(v => String(v.patch) === p);
                if (match) fullValues.push(match);
                else fullValues.push({patch: p, champion: champion, rank: fallRank, presence_rate: 0});
            });

            if (fullValues.every(d => d.rank > maxRank)) return;

            const path = svg.append("path")
                .datum(fullValues)
                .attr("fill", "none")
                .attr("stroke", color(champion))
                .attr("stroke-width", 2)
                .attr("opacity", 0.6)
                .attr("d", line);

            const highlight = function() {
                d3.select("#bump-chart svg").selectAll("path").attr("opacity", 0.05);
                path.attr("opacity", 1).attr("stroke-width", 5);
            };
            const reset = function() {
                d3.select("#bump-chart svg").selectAll("path").attr("opacity", 0.6).attr("stroke-width", 2);
            };

            path.on("mouseover", highlight).on("mouseout", reset);

            const nodes = svg.append("g").selectAll(".node")
                .data(fullValues.filter(d => d.rank <= maxRank))
                .enter().append("g")
                .attr("transform", d => `translate(${x(String(d.patch))},${y(d.rank)})`)
                .on("mouseover", function(event, d) {
                    highlight();
                    tooltip.style("opacity", 1).html(`<b>${d.champion}</b><br/>Patch: ${d.patch}<br/>Rank: #${d.rank}<br/>Presencia: ${d.presence_rate.toFixed(1)}%`)
                        .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 28) + "px");
                })
                .on("mouseout", function() {
                    reset();
                    tooltip.style("opacity", 0);
                });

            nodes.append("image")
                .attr("href", d => this.getIconUrl(d.champion))
                .attr("x", -12)
                .attr("y", -12)
                .attr("width", 24)
                .attr("height", 24)
                .attr("clip-path", "url(#bump-clip)")
                .attr("onerror", "this.style.display='none'");
        });
    }
}

// Inicializar la sección cuando el DOM esté listo
document.addEventListener("DOMContentLoaded", () => {
    const section2 = new Section2();
    section2.init();
});
