class Section3 {
    constructor() {
        this.data = { div: [], heat: [], exc: [] };
        this.state = {
            allPatches: [],
            currentPatchIndex: 0,
            currentCtx: 'Series',
            currentView: 'global',
            currentRole: 'top'
        };
        
        // Divergence constants
        this.MAX_CHAMPS = 10;
        this.DIV_ROW_H = 64;
        this.DIV_MARGIN = { top: 20, right: 20, bottom: 50, left: 145 };
        this.TIER_COLORS = {
            'Tier 1: Crítica':   '#e74c3c',
            'Tier 2: Pool':      '#e67e22',
            'Tier 3: Unificada': '#27ae60',
        };
        this.MIN_COLOR = '#1a78c2';
        this.MAX_COLOR = '#e85c0d';
        
        // Heatmap constants
        this.ICON_SIZE = 26;
        this.CELL_H    = 34;
        this.HEAT_MARGIN = { top: 50, right: 20, bottom: 20, left: 155 };
        this.colorScale = d3.scaleSequential().domain([0, 100]).interpolator(d3.interpolateOranges);
        
        this.tooltipDiv = d3.select("body").append("div").attr("class", "div-tooltip")
            .style("opacity", 0).style("position", "absolute")
            .style("background", "var(--tooltip-bg)").style("color", "var(--tooltip-text)")
            .style("padding", "8px 12px").style("border", "1px solid var(--border-color)")
            .style("border-radius", "4px").style("pointer-events", "none")
            .style("font-size", "12px").style("z-index", 9999);
            
        this.tooltipHeat = d3.select("body").append("div").attr("class", "hm-tooltip")
            .style("opacity", 0).style("position", "absolute")
            .style("background", "var(--tooltip-bg)").style("color", "var(--tooltip-text)")
            .style("padding", "8px 12px").style("border", "1px solid var(--border-color)")
            .style("border-radius", "4px").style("pointer-events", "none")
            .style("font-size", "12px").style("line-height", "1.6").style("z-index", 9999);
    }

    getIconUrl(champName) {
        const safe = champName.replace(/'/g, '').replace(/ /g, '_').replace(/\./g, '');
        return `../champion_icons/${safe}.png`;
    }

    init() {
        Promise.all([
            d3.csv("export/section3/vis3_1_divergence.csv"),
            d3.csv("export/section3/vis3_2_heatmap.csv"),
            d3.csv("export/section3/vis3_3_exceptions.csv").catch(() => []) // exceptions may be empty
        ]).then(([divData, heatData, excData]) => {
            
            divData.forEach(d => {
                d.global_presence = +d.global_presence;
                d.max_presence = +d.max_presence;
                d.min_presence = +d.min_presence;
                d.delta_presence = +d.delta_presence;
                d.min_flex_rate = +d.min_flex_rate;
                d.max_flex_rate = +d.max_flex_rate;
                d.min_pick_ban_ratio = +d.min_pick_ban_ratio;
                d.max_pick_ban_ratio = +d.max_pick_ban_ratio;
                d.min_pick_rate = +d.min_pick_rate;
                d.max_pick_rate = +d.max_pick_rate;
            });
            heatData.forEach(d => {
                d.presence_rate = +d.presence_rate;
                d.sample_size = +d.sample_size;
                d.total_games = +d.total_games;
            });

            this.data.div = divData;
            this.data.heat = heatData;
            this.data.exc = excData || [];
            
            this.state.allPatches = [...new Set(divData.map(d => String(d.patch)))].sort((a,b) => {
                const pa = a.split('.').map(Number);
                const pb = b.split('.').map(Number);
                for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
                    const diff = (pa[i] || 0) - (pb[i] || 0);
                    if (diff !== 0) return diff;
                }
                return 0;
            });
            
            this.state.currentPatchIndex = this.state.allPatches.length - 1;
            
            this.setupUI();
            this.render();
            
            document.addEventListener('themeChanged', () => this.render());
        }).catch(e => console.error("Error loading Section 3 data:", e));
    }

    setupUI() {
        // Slider
        const slider = d3.select("#s3-patch-slider")
            .attr("max", this.state.allPatches.length - 1)
            .attr("value", this.state.currentPatchIndex)
            .on("input", (e) => {
                this.state.currentPatchIndex = +e.target.value;
                this.updateContextButtons();
                this.render();
            });
            
        // Controles Formato
        d3.selectAll("#s3-ctx-bo1, #s3-ctx-series").on("click", (e) => {
            if (d3.select(e.currentTarget).classed("disabled")) return;
            this.state.currentCtx = d3.select(e.currentTarget).attr("data-ctx");
            d3.selectAll("#s3-ctx-bo1, #s3-ctx-series").classed("selected", false).style("opacity", 0.5).style("border", "1px solid var(--border-color)");
            d3.select(e.currentTarget).classed("selected", true).style("opacity", 1).style("border", "1px solid var(--color-sel)");
            this.render();
        });
        
        // Controles Vista
        d3.selectAll("#s3-view-global, #s3-view-roles").on("click", (e) => {
            this.state.currentView = d3.select(e.currentTarget).attr("data-view");
            d3.selectAll("#s3-view-global, #s3-view-roles").classed("selected", false).style("opacity", 0.5).style("border", "1px solid var(--border-color)");
            d3.select(e.currentTarget).classed("selected", true).style("opacity", 1).style("border", "1px solid var(--color-sel)");
            
            if (this.state.currentView === 'roles') {
                d3.select("#s3-role-group").style("display", "flex");
                d3.select("#s3-role-divider").style("display", "block");
            } else {
                d3.select("#s3-role-group").style("display", "none");
                d3.select("#s3-role-divider").style("display", "none");
            }
            this.render();
        });
        
        // Controles Rol
        d3.selectAll("#s3-role-group [data-role]").on("click", (e) => {
            d3.selectAll("#s3-role-group [data-role]").classed("selected", false).style("opacity", 0.5).style("border", "1px solid var(--border-color)");
            d3.select(e.currentTarget).classed("selected", true).style("opacity", 1).style("border", "1px solid var(--color-sel)");
            this.state.currentRole = d3.select(e.currentTarget).attr("data-role");
            this.render();
        });

        const layout = d3.select("#section3-content");
        layout.selectAll("*").remove();
        
        const divLayout = layout.append("div").style("display", "flex").style("justify-content", "center").style("gap", "24px").style("align-items", "flex-start").style("flex-wrap", "wrap");
        this.svgWrapDiv = divLayout.append("div").style("flex", "1").style("min-width", "400px");

        this.svgRootDiv = this.svgWrapDiv.append("svg").style("display", "block").style("margin", "0 auto");
        this.gDiv = this.svgRootDiv.append("g").attr("transform", `translate(${this.DIV_MARGIN.left},${this.DIV_MARGIN.top})`);
        
        // Heatmap SVG
        const hmContainer = d3.select("#heatmap-container");
        hmContainer.selectAll("*").remove();
        this.svgRootHeat = hmContainer.append("svg").style("display", "block").style("margin", "0 auto");
        this.gHeat = this.svgRootHeat.append("g");
        
        this.updateContextButtons();
    }
    
    updateContextButtons() {
        const patch = this.state.allPatches[this.state.currentPatchIndex];
        d3.select("#s3-patch-display").text("Parche: " + patch);
        
        const hasBo1 = this.data.heat.some(d => String(d.patch) === patch && d.context === "Bo1");
        const hasSeries = this.data.heat.some(d => String(d.patch) === patch && d.context === "Series");
        
        d3.select("#s3-ctx-bo1").classed("disabled", !hasBo1).style("display", hasBo1 ? "block" : "none");
        d3.select("#s3-ctx-series").classed("disabled", !hasSeries).style("display", hasSeries ? "block" : "none");
        
        if (!hasBo1 && this.state.currentCtx === "Bo1" && hasSeries) {
            this.state.currentCtx = "Series";
        } else if (!hasSeries && this.state.currentCtx === "Series" && hasBo1) {
            this.state.currentCtx = "Bo1";
        }
        
        d3.selectAll("#s3-ctx-bo1, #s3-ctx-series").classed("selected", false).style("opacity", 0.5);
        if (this.state.currentCtx === "Bo1") d3.select("#s3-ctx-bo1").classed("selected", true).style("opacity", 1);
        if (this.state.currentCtx === "Series") d3.select("#s3-ctx-series").classed("selected", true).style("opacity", 1);
    }

    render() {
        this.renderHeatmap();
        this.renderPermabans();
        this.renderDivergence();
    }
    
    // --- HEATMAP ---
    renderHeatmap() {
        this.gHeat.selectAll('*').remove();
        const patch = this.state.allPatches[this.state.currentPatchIndex];
        const ctx = this.state.currentCtx;
        
        let dHeat = this.data.heat.filter(d => String(d.patch) === patch && d.context === ctx);
        
        if (dHeat.length === 0) {
            this.svgRootHeat.attr('width', 0).attr('height', 0);
            return;
        }

        let chartData = [], champOrder = [];
        const leagueOrder = [...new Set(dHeat.map(r => r.league))].sort();

        if (this.state.currentView === 'global') {
            // Aggregate globally if needed, wait, the data has roles...
            // the original code just summed/averaged across roles? No, the original data `global` had presence.
            // Since our data has roles, we need to average the presence_rate for each champ across leagues for 'global' view?
            // Actually, in our pipeline we only exported meta_roles_df which has positions. 
            // Wait, for global view we can just average the position presence rates, or we can't because they might overlap.
            // Wait, in presence.py we output meta_roles_df which has 'position'. 
            // If the user wants "Brutos" (global), we just take the SUM of presence across roles? No, presence is per game.
            // Let's just group by champion and average their presence rate across all leagues for the ordering,
            // and sum across positions? 
            // Wait, a champion can only be in ONE position per game. So sum(presence_rate) over positions = global presence!
            const globalDataRaw = d3.rollup(dHeat, 
                v => d3.sum(v, r => r.presence_rate), 
                r => r.league + '§' + r.champion
            );
            
            const globalDataArr = Array.from(globalDataRaw, ([k, v]) => {
                const [l, c] = k.split('§');
                return { league: l, champion: c, presence_rate: v, _isGlobal: true };
            });
            
            const champAvg = d3.rollup(globalDataArr,
                v => d3.mean(v, r => r.presence_rate),
                r => r.champion
            );
            champOrder = [...champAvg.entries()].sort((a,b) => b[1]-a[1]).slice(0,15).map(e => e[0]);
            chartData = globalDataArr.filter(r => champOrder.includes(r.champion));
            
        } else {
            const roleData = dHeat.filter(r => r.position === this.state.currentRole);
            if (roleData.length === 0) {
                this.svgRootHeat.attr('width', 0).attr('height', 0);
                return;
            }
            const champAvg = d3.rollup(roleData,
                v => d3.mean(v, r => r.presence_rate),
                r => r.champion
            );
            champOrder = [...champAvg.entries()].sort((a,b) => b[1]-a[1]).slice(0,15).map(e => e[0]);
            chartData = roleData.filter(r => champOrder.includes(r.champion));
        }

        if (champOrder.length === 0) { this.svgRootHeat.attr('width',0).attr('height',0); return; }

        const cellW  = 100;
        const innerW = cellW * leagueOrder.length;
        const innerH = this.CELL_H * champOrder.length;
        this.svgRootHeat.attr('width', innerW + this.HEAT_MARGIN.left + this.HEAT_MARGIN.right)
                        .attr('height', innerH + this.HEAT_MARGIN.top + this.HEAT_MARGIN.bottom);
        this.gHeat.attr('transform', `translate(${this.HEAT_MARGIN.left},${this.HEAT_MARGIN.top})`);

        const x = d3.scaleBand().domain(leagueOrder).range([0, innerW]).padding(0.06);
        const y = d3.scaleBand().domain(champOrder).range([0, innerH]).padding(0.08);

        this.gHeat.append('g').attr('class','x-axis-g')
            .attr('transform','translate(0,-6)')
            .call(d3.axisTop(x).tickSize(0))
            .call(gx => gx.select('.domain').remove())
            .selectAll('text')
            .style('fill','var(--text-color)').style('font-size','13px').style('font-weight','bold');

        const yRows = this.gHeat.selectAll('.y-row').data(champOrder).enter()
            .append('g').attr('class','y-row')
            .attr('transform', champ => `translate(0,${y(champ)})`);

        yRows.append('image')
            .attr('href', champ => this.getIconUrl(champ))
            .attr('x', -(this.HEAT_MARGIN.left - 8)).attr('y', (y.bandwidth() - this.ICON_SIZE) / 2)
            .attr('width', this.ICON_SIZE).attr('height', this.ICON_SIZE)
            .on('error', function() { d3.select(this).attr('href',''); });

        yRows.append('text')
            .attr('x', -(this.HEAT_MARGIN.left - this.ICON_SIZE - 14)).attr('y', y.bandwidth()/2).attr('dy','0.35em')
            .style('fill','var(--text-color)').style('font-size','12px').style('font-weight','bold')
            .text(champ => champ);

        const lookup = new Map(chartData.map(r => [r.league+'§'+r.champion, r]));
        const allCells = [];
        champOrder.forEach(c => leagueOrder.forEach(l => {
            const r = lookup.get(l+'§'+c);
            allCells.push(r || { league:l, champion:c, presence_rate:0, _empty:true });
        }));

        const self = this;
        this.gHeat.selectAll('.cell').data(allCells, r => r.league+'§'+r.champion).enter()
            .append('rect').attr('class','cell')
            .attr('x', r => x(r.league)).attr('y', r => y(r.champion))
            .attr('width', x.bandwidth()).attr('height', y.bandwidth())
            .attr('rx',4).attr('ry',4)
            .style('stroke','var(--bg-color)').style('stroke-width',2)
            .style('fill', r => r._empty ? 'var(--card-bg)' : this.colorScale(+r.presence_rate))
            .style('opacity', r => r._empty ? 0.3 : 1)
            .on('mouseover', function(event, r) {
                if (r._empty) return;
                d3.select(this).style('stroke','#fff').style('stroke-width',2);
                self.tooltipHeat.html(`<strong>${r.champion}</strong> — ${r.league}<br/>Presencia: <strong>${(+r.presence_rate).toFixed(1)}%</strong>`)
                    .style('left',(event.pageX+14)+'px').style('top',(event.pageY-40)+'px')
                    .transition().duration(150).style('opacity',1);
            })
            .on('mousemove', e => self.tooltipHeat.style('left',(e.pageX+14)+'px').style('top',(e.pageY-40)+'px'))
            .on('mouseout', function() {
                d3.select(this).style('stroke','var(--bg-color)').style('stroke-width',2);
                self.tooltipHeat.transition().duration(300).style('opacity',0);
            });

        this.gHeat.selectAll('.cell-text').data(allCells.filter(r => !r._empty), r => r.league+'§'+r.champion).enter()
            .append('text').attr('class','cell-text')
            .attr('x', r => x(r.league)+x.bandwidth()/2).attr('y', r => y(r.champion)+y.bandwidth()/2)
            .attr('dy','0.35em').attr('text-anchor','middle')
            .style('font-size','11px').style('font-weight','bold').style('pointer-events','none')
            .style('fill', r => (+r.presence_rate > 45) ? '#fff' : '#111')
            .text(r => (+r.presence_rate).toFixed(0)+'%');
    }
    
    // --- PERMABANS ---
    renderPermabans() {
        const patch = this.state.allPatches[this.state.currentPatchIndex];
        const ctx = this.state.currentCtx;
        
        let exceptions = this.data.exc.filter(d => String(d.patch) === patch && d.context === ctx && d.exception_type === 'permaban_global');
        const numLeagues = [...new Set(this.data.heat.filter(d => String(d.patch) === patch && d.context === ctx).map(r=>r.league))].length;
        
        const jailList = d3.select('#permaban-list');
        jailList.selectAll('*').remove();
        
        const byChamp = d3.rollup(exceptions, v => v.map(x => x.league), r => r.champion);

        if (byChamp.size === 0) {
            jailList.append('div').style('color','var(--text-muted)').style('font-size','12px')
                .text('Ninguno en este parche/contexto.');
            return;
        }

        jailList.append('div').style('font-size','10px').style('color','var(--text-muted)').style('margin-bottom','8px')
            .text(`${byChamp.size} campeón/es · ${numLeagues} liga/s activas`);

        byChamp.forEach((leagues, champ) => {
            const detailStr = exceptions.find(e => e.champion === champ)?.detail || "";
            const match = detailStr.match(/Ban rate (\d+\.\d+)%/);
            const br = match ? match[1] + "%" : "";
            
            const item = jailList.append('div')
                .style('display','flex').style('align-items','center').style('gap','8px')
                .style('padding','5px 8px').style('background','rgba(220,80,60,0.1)')
                .style('border-left','3px solid #c0392b').style('border-radius','3px').style('margin-bottom','4px');
                
            item.append('img').attr('src', this.getIconUrl(champ))
                .style('width','24px').style('height','24px').style('border-radius','50%')
                .on('error', function() { d3.select(this).style('display','none'); });
                
            const tb = item.append('div').style('display','flex').style('flex-direction','column');
            tb.append('span').style('font-weight','bold').style('color','var(--text-color)').style('font-size','12px').text(champ);
            tb.append('span').style('color','var(--text-muted)').style('font-size','10px').text(`${leagues.join(', ')} (${br} BR)`);
        });
    }

    // --- DIVERGENCIA ---
    renderDivergence() {
        const patch = this.state.allPatches[this.state.currentPatchIndex];
        const ctx = this.state.currentCtx;
        
        this.gDiv.selectAll("*").remove();
        this.svgWrapDiv.selectAll("p.div-msg").remove();

        const patchData = this.data.div.filter(d => String(d.patch) === patch && d.context === ctx);
        const isSingleRegion = patchData.length > 0 && patchData.every(d => d.delta_presence === 0);

        if (patchData.length === 0 || isSingleRegion) {
            this.svgRootDiv.attr("width", 0).attr("height", 0);
            const msg = isSingleRegion 
                ? "No hay divergencia posible: solo hay datos de 1 región activa en este parche y formato." 
                : "Sin datos para este parche/contexto.";
            this.svgWrapDiv.append("p").attr("class", "div-msg").style("color", "var(--text-muted)").style("padding", "10px").text(msg);
            return;
        }

        const rows = patchData.slice(0, this.MAX_CHAMPS);
        const innerW = Math.max(400, this.svgWrapDiv.node().getBoundingClientRect().width - this.DIV_MARGIN.left - this.DIV_MARGIN.right - 10) || 500;
        const innerH = rows.length * this.DIV_ROW_H;

        this.svgRootDiv.attr("width", innerW + this.DIV_MARGIN.left + this.DIV_MARGIN.right)
                       .attr("height", innerH + this.DIV_MARGIN.top + this.DIV_MARGIN.bottom);

        const x = d3.scaleLinear().domain([0, 100]).range([0, innerW]).nice();

        this.gDiv.append("g").attr("class", "x-grid")
            .attr("transform", `translate(0,0)`)
            .call(d3.axisBottom(x).ticks(10).tickSize(innerH).tickFormat(""))
            .call(gr => gr.select(".domain").remove())
            .selectAll("line").style("stroke", "var(--border-color)").style("stroke-dasharray", "3,3").style("opacity", 0.3);

        this.gDiv.append("g").attr("transform", `translate(0,${innerH})`)
            .call(d3.axisBottom(x).ticks(10).tickFormat(d => d + "%"))
            .call(ax => { ax.select(".domain").attr("stroke","var(--border-color)"); ax.selectAll("line").style("stroke","var(--border-color)"); })
            .selectAll("text").style("fill", "var(--text-color)").style("font-size", "11px");

        this.gDiv.append("text")
            .attr("x", innerW/2).attr("y", innerH + this.DIV_MARGIN.bottom - 6)
            .attr("text-anchor", "middle")
            .style("fill", "var(--text-muted)").style("font-size", "11px")
            .text("Tasa de Presencia (%)");

        const ICON = 24;
        const rowG = this.gDiv.selectAll(".div-row").data(rows, r => r.champion)
            .enter().append("g").attr("class", "div-row")
            .attr("transform", (r, i) => `translate(0,${i * this.DIV_ROW_H + this.DIV_ROW_H / 2})`);

        rowG.append("rect")
            .attr("x", 0).attr("width", innerW)
            .attr("y", -this.DIV_ROW_H/2).attr("height", this.DIV_ROW_H)
            .style("fill", (r, i) => i % 2 === 0 ? "var(--card-bg)" : "transparent").style("opacity", 0.5);

        if (this.svgRootDiv.select("#clip-s3").empty()) {
            this.svgRootDiv.append("defs").append("clipPath")
                .attr("id", "clip-s3")
                .attr("clipPathUnits", "objectBoundingBox")
                .append("circle").attr("cx", 0.5).attr("cy", 0.5).attr("r", 0.5);
        }

        rowG.append("image")
            .attr("href", r => this.getIconUrl(r.champion))
            .attr("x", -(this.DIV_MARGIN.left - 20))
            .attr("y", -ICON/2)
            .attr("width", ICON).attr("height", ICON)
            .attr("clip-path", "url(#clip-s3)")
            .attr("onerror", "this.style.display='none'");

        rowG.append("text")
            .attr("x", -(this.DIV_MARGIN.left - 20) + ICON + 10)
            .attr("y", -4)
            .style("fill", "var(--text-color)").style("font-size", "13px").style("font-weight", "bold")
            .text(r => r.champion);

        rowG.append("text")
            .attr("x", -(this.DIV_MARGIN.left - 20) + ICON + 10)
            .attr("y", 12)
            .style("fill", r => this.TIER_COLORS[r.divergence_tier] || "var(--text-muted)")
            .style("font-size", "10px").style("font-weight", "bold")
            .text(r => r.divergence_tier);

        rowG.append("line")
            .attr("x1", r => x(+r.min_presence)).attr("x2", r => x(+r.max_presence))
            .attr("y1", 0).attr("y2", 0)
            .attr("stroke", "var(--text-muted)").attr("stroke-width", 2).attr("stroke-dasharray", "4,3").style("opacity", 0.5);

        // Delta text background and text
        const deltaG = rowG.append("g").attr("transform", r => `translate(${(x(+r.min_presence) + x(+r.max_presence))/2}, 0)`);
        
        deltaG.append("rect")
            .attr("x", -20).attr("y", -8)
            .attr("width", 40).attr("height", 16)
            .attr("fill", "var(--bg-color)").attr("rx", 4);
            
        deltaG.append("text")
            .attr("text-anchor", "middle").attr("dy", "0.35em")
            .style("font-size", "11px").style("font-weight", "bold").style("fill", r => this.TIER_COLORS[r.divergence_tier] || "var(--text-color)")
            .text(r => `Δ ${(+r.delta_presence).toFixed(0)}%`);

        const self = this;
        rowG.append("circle")
            .attr("cx", r => x(+r.min_presence)).attr("cy", 0).attr("r", 8)
            .attr("fill", this.MIN_COLOR).attr("stroke", "var(--bg-color)").attr("stroke-width", 1.5)
            .style("cursor", "pointer")
            .on("mouseover", function(e,r) { self.showTipDiv(e,r,'min'); })
            .on("mousemove", function(e)   { self.moveTipDiv(e); })
            .on("mouseout",  () => self.hideTipDiv());

        rowG.append("circle")
            .attr("cx", r => x(+r.max_presence)).attr("cy", 0).attr("r", 8)
            .attr("fill", this.MAX_COLOR).attr("stroke", "var(--bg-color)").attr("stroke-width", 1.5)
            .style("cursor", "pointer")
            .on("mouseover", function(e,r) { self.showTipDiv(e,r,'max'); })
            .on("mousemove", function(e)   { self.moveTipDiv(e); })
            .on("mouseout",  () => self.hideTipDiv());

        const minTextG = rowG.append("g").attr("transform", r => `translate(${x(+r.min_presence)}, 0)`);
        minTextG.append("text").attr("y", 16).attr("text-anchor", "middle").style("font-size", "11px").style("fill", this.MIN_COLOR).style("font-weight", "bold").text(r => r.min_region);
        minTextG.append("text").attr("y", 28).attr("text-anchor", "middle").style("font-size", "10px").style("fill", "var(--text-muted)").text(r => `${(+r.min_presence).toFixed(0)}%`);

        const maxTextG = rowG.append("g").attr("transform", r => `translate(${x(+r.max_presence)}, 0)`);
        maxTextG.append("text").attr("y", -14).attr("text-anchor", "middle").style("font-size", "11px").style("fill", this.MAX_COLOR).style("font-weight", "bold").text(r => r.max_region);
        maxTextG.append("text").attr("y", -26).attr("text-anchor", "middle").style("font-size", "10px").style("fill", "var(--text-muted)").text(r => `${(+r.max_presence).toFixed(0)}%`);
    }

    showTipDiv(event, r, side) {
        const isMin = side === 'min';
        const region   = isMin ? r.min_region   : r.max_region;
        const presence = isMin ? r.min_presence : r.max_presence;
        const flex     = isMin ? r.min_flex_rate : r.max_flex_rate;
        const pb       = isMin ? r.min_pick_ban_ratio : r.max_pick_ban_ratio;
        const pr       = isMin ? r.min_pick_rate : r.max_pick_rate;
        const tierColor = this.TIER_COLORS[r.divergence_tier] || "var(--text-color)";
        this.tooltipDiv.html(`
            <div style="border-bottom: 1px solid var(--border-color); padding-bottom: 6px; margin-bottom: 8px;">
                <strong style="font-size: 14px;">${r.champion}</strong> <span style="color: ${tierColor}; font-size: 10px; float: right; margin-top: 3px;">${r.divergence_tier}</span>
            </div>
            <div style="margin-bottom: 4px;">${isMin?'🔵 Mín':'🟠 Máx'} Presencia: <strong style="color: ${isMin ? this.MIN_COLOR : this.MAX_COLOR}">${region} — ${(+presence).toFixed(1)}%</strong></div>
            <div style="margin-bottom: 8px;">Divergencia (Delta): <strong>${(+r.delta_presence).toFixed(1)}%</strong></div>
            <div style="padding-top: 8px; border-top: 1px dashed var(--border-color); display: flex; justify-content: space-between; gap: 15px;">
                <span>Flex: <strong>${(+flex).toFixed(0)}%</strong></span>
                <span>P/B: <strong>${(+pb).toFixed(2)}</strong></span>
            </div>
        `)
            .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 30) + "px")
            .style("opacity", 1)
            .style("box-shadow", "0 4px 12px rgba(0,0,0,0.3)")
            .style("padding", "10px");
    }
    moveTipDiv(e) { this.tooltipDiv.style("left", (e.pageX + 15) + "px").style("top", (e.pageY - 30) + "px"); }
    hideTipDiv()  { this.tooltipDiv.style("opacity", 0); }
}

document.addEventListener("DOMContentLoaded", () => {
    const section3 = new Section3();
    section3.init();
});
