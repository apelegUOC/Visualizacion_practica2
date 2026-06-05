// js/section1.js

class Section1 {
    constructor() {
        this.currentFormat = "ALL";
        this.dataDist = [];
        this.dataFearless = [];
        this.dataMatrix = [];
        this.dataMatrixGame = [];
        this.tooltip = d3.select("#tooltip");
    }

    init() {
        Promise.all([
            d3.csv("export/section1/vis1_1_distribution.csv", d3.autoType),
            d3.csv("export/section1/vis1_2_fearless.csv", d3.autoType),
            d3.csv("export/section1/vis1_3_matrix.csv", d3.autoType),
            d3.csv("export/section1/vis1_4_matrix_game.csv", d3.autoType)
        ]).then(files => {
            [this.dataDist, this.dataFearless, this.dataMatrix, this.dataMatrixGame] = files;
            
            d3.selectAll("#vis1-1-paradigma .region-cb-label").on("click", (e) => {
                const btn = d3.select(e.currentTarget);
                // Reset all
                d3.selectAll("#vis1-1-paradigma .region-cb-label")
                  .classed("selected", false)
                  .style("border", "1px solid var(--border-color)");
                // Highlight selected
                btn.classed("selected", true)
                   .style("border", "1px solid var(--color-sel)");
                
                this.currentFormat = btn.attr("data-format");
                this.renderAll();
            });
            
            document.addEventListener('themeChanged', () => this.renderAll());
            
            this.renderAll();
        }).catch(err => console.error("Error cargando Section 1:", err));
    }

    getChartStroke() {
        return getComputedStyle(document.body).getPropertyValue('--chart-stroke').trim() || '#f7f3ed';
    }
    
    getTextColor() {
        return getComputedStyle(document.body).getPropertyValue('--text-color').trim() || '#333';
    }

    renderAll() {
        const dist = this.dataDist.filter(d => d.contexto_formato === this.currentFormat);
        const fearless = this.dataFearless.filter(d => d.contexto_formato === this.currentFormat);
        const matrix = this.dataMatrix.filter(d => d.contexto_formato === this.currentFormat);
        const matrixGame = this.dataMatrixGame.filter(d => d.contexto_formato === this.currentFormat);
        
        this.updateDistributionChart(dist);
        this.updateMatrixChart(matrix);
        this.updateMatrixGameChart(matrixGame);
        this.updateFearlessChart(fearless);
    }

    // -----------------------------------------------------------------
    // VIS 1.1: DISTRIBUCIÓN
    // -----------------------------------------------------------------
    updateDistributionChart(data) {
        d3.select("#dist-chart").selectAll("*").remove();

        const margin = { top: 40, right: 20, bottom: 40, left: 90 };
        const width = 450 - margin.left - margin.right;
        const height = 150 - margin.top - margin.bottom;

        const svg = d3.select("#dist-chart").append("svg")
            .attr("width", width + margin.left + margin.right)
            .attr("height", height + margin.top + margin.bottom)
            .append("g").attr("transform", `translate(${margin.left},${margin.top})`);

        const sides = ["Blue"];
        const blueData = data.filter(d => d.side === "Blue");

        const y = d3.scaleBand().domain(sides).range([0, height]).padding(0.3);
        const x = d3.scaleLinear().domain([0, 100]).range([0, width]);

        svg.append("g").attr("class", "axis").call(d3.axisLeft(y).tickSize(0)).selectAll("text").style("font-size", "14px");
        svg.append("g").attr("class", "axis").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x).ticks(5).tickFormat(d => d + "%"));

        const colorPick = { 1: "#2980b9", 0: "#e67e22" };
        blueData.sort((a,b) => b.firstPick - a.firstPick);
        
        let xOffset = 0;
        const strokeColor = this.getChartStroke();
        const tooltip = this.tooltip;

        blueData.forEach(d => {
            let w = x(d.percentage);
            
            svg.append("rect")
                .attr("y", y("Blue"))
                .attr("x", xOffset)
                .attr("height", y.bandwidth())
                .attr("width", w)
                .attr("fill", colorPick[d.firstPick])
                .attr("stroke", strokeColor).attr("stroke-width", 2)
                .on("mouseover", function(event) {
                    d3.select(this).attr("opacity", 0.8);
                    tooltip.style("opacity", 1).html(`<b>Blue Side + ${d.firstPick === 1 ? "First Pick" : "Second Pick"}</b><br/>Partidas: ${d.games_count}<br/>Frecuencia: ${d.percentage.toFixed(1)}%`)
                        .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 28) + "px");
                })
                .on("mouseout", function() {
                    d3.select(this).attr("opacity", 1);
                    tooltip.style("opacity", 0);
                });
                
            if (d.percentage > 10) {
                svg.append("text")
                    .attr("y", y("Blue") + y.bandwidth()/2 + 4)
                    .attr("x", xOffset + w/2)
                    .attr("text-anchor", "middle")
                    .attr("fill", "white")
                    .style("font-size", "12px").style("font-weight", "bold")
                    .style("pointer-events", "none")
                    .text(`${d.percentage.toFixed(1)}%`);
            }
            xOffset += w;
        });

        const legend = svg.append("g").attr("transform", `translate(0, -25)`);
        legend.append("rect").attr("x", 0).attr("width", 12).attr("height", 12).attr("fill", colorPick[1]);
        legend.append("text").attr("x", 18).attr("y", 10).text("First Pick").style("font-size", "12px").attr("fill", this.getTextColor());
        legend.append("rect").attr("x", 100).attr("width", 12).attr("height", 12).attr("fill", colorPick[0]);
        legend.append("text").attr("x", 118).attr("y", 10).text("Second Pick").style("font-size", "12px").attr("fill", this.getTextColor());
    }

    // -----------------------------------------------------------------
    // VIS 1.3: MATRIZ GLOBAL
    // -----------------------------------------------------------------
    updateMatrixChart(data) {
        d3.select("#matrix-chart").selectAll("*").remove();

        if (data.length === 0) {
            d3.select("#matrix-chart").html("<p style='padding:20px; color:#999'>No hay datos para este formato.</p>");
            return;
        }

        const margin = { top: 60, right: 20, bottom: 40, left: 60 };
        const width = 400 - margin.left - margin.right;
        const height = 300 - margin.top - margin.bottom;

        const svg = d3.select("#matrix-chart").append("svg")
            .attr("width", width + margin.left + margin.right)
            .attr("height", height + margin.top + margin.bottom)
            .append("g").attr("transform", `translate(${margin.left},${margin.top})`);

        const xLabels = ["First Pick", "Second Pick"];
        const yLabels = ["Blue", "Red"];

        const x = d3.scaleBand().domain(xLabels).range([0, width]).padding(0.05);
        const y = d3.scaleBand().domain(yLabels).range([0, height]).padding(0.05);

        const color = d3.scaleLinear()
            .domain([45, 50, 55])
            .range(["#c0392b", "#7f8c8d", "#27ae60"]) // #7f8c8d instead of nearly white for better dark theme visibility
            .clamp(true);

        svg.append("g").attr("class", "axis").call(d3.axisLeft(y).tickSize(0)).select(".domain").remove();
        svg.append("g").attr("class", "axis").attr("transform", `translate(0,-30)`).call(d3.axisTop(x).tickSize(0)).select(".domain").remove();

        const tooltip = this.tooltip;

        svg.selectAll("rect.cell")
            .data(data)
            .enter().append("rect")
            .attr("class", "cell")
            .attr("x", d => x(d.firstPick === 1 ? "First Pick" : "Second Pick"))
            .attr("y", d => y(d.side))
            .attr("width", x.bandwidth())
            .attr("height", y.bandwidth())
            .attr("fill", d => color(d.winrate))
            .attr("rx", 4)
            .on("mouseover", function(event, d) {
                d3.select(this).attr("stroke", "#fff").attr("stroke-width", 2);
                tooltip.style("opacity", 1).html(`<b>${d.side} + ${d.firstPick === 1 ? "First Pick" : "Second Pick"}</b><br/>Winrate: ${d.winrate.toFixed(2)}%<br/>Partidas: ${d.total_games}`)
                    .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 28) + "px");
            })
            .on("mouseout", function() {
                d3.select(this).attr("stroke", "none");
                tooltip.style("opacity", 0);
            });

        svg.selectAll("text.val")
            .data(data)
            .enter().append("text")
            .attr("x", d => x(d.firstPick === 1 ? "First Pick" : "Second Pick") + x.bandwidth()/2)
            .attr("y", d => y(d.side) + y.bandwidth()/2 + 6)
            .attr("text-anchor", "middle")
            .text(d => d.winrate.toFixed(1) + "%")
            .style("font-size", "18px").style("font-weight", "bold")
            .style("fill", "white")
            .style("pointer-events", "none")
            .style("text-shadow", "0px 1px 2px rgba(0,0,0,0.8)"); // Para que se lea siempre
    }

    // -----------------------------------------------------------------
    // VIS 1.4: EVOLUCIÓN MATRIZ
    // -----------------------------------------------------------------
    updateMatrixGameChart(data) {
        d3.select("#matrix-game-chart").selectAll("*").remove();

        if (data.length === 0 || this.currentFormat === "Contexto_Bo1") {
            d3.select("#matrix-game-chart").html("<p style='padding:20px; color:#999'>En formato Bo1 (Mejor de 1) no hay múltiples partidas.</p>");
            return;
        }

        const margin = { top: 40, right: 180, bottom: 50, left: 60 };
        const width = 950 - margin.left - margin.right;
        const height = 400 - margin.top - margin.bottom;

        const svg = d3.select("#matrix-game-chart").append("svg")
            .attr("width", width + margin.left + margin.right)
            .attr("height", height + margin.top + margin.bottom)
            .append("g").attr("transform", `translate(${margin.left},${margin.top})`);

        const games = [...new Set(data.map(d => d.game))].sort((a,b)=>a-b);
        const x = d3.scalePoint().domain(games.map(g => "Game " + g)).range([0, width]);
        const y = d3.scaleLinear().domain([35, 65]).nice().range([height, 0]);

        svg.append("g").attr("class", "axis").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x));
        svg.append("g").attr("class", "axis").call(d3.axisLeft(y).tickFormat(d => d + "%"));
        
        svg.append("line").attr("x1", 0).attr("x2", width).attr("y1", y(50)).attr("y2", y(50))
            .attr("stroke", this.getTextColor()).attr("stroke-dasharray", "4,4").attr("opacity", 0.5);

        const line = d3.line()
            .x(d => x("Game " + d.game))
            .y(d => y(d.winrate))
            .curve(d3.curveMonotoneX);

        const configs = [
            { name: "Blue + First Pick",  filter: d => d.side==='Blue' && d.firstPick===1, color: "#2980b9", dash: "" },
            { name: "Blue + Second Pick", filter: d => d.side==='Blue' && d.firstPick===0, color: "#3498db", dash: "5,5" },
            { name: "Red + First Pick",   filter: d => d.side==='Red' && d.firstPick===1,  color: "#c0392b", dash: "" },
            { name: "Red + Second Pick",  filter: d => d.side==='Red' && d.firstPick===0,  color: "#e74c3c", dash: "5,5" }
        ];

        const strokeColor = this.getChartStroke();
        const tooltip = this.tooltip;

        configs.forEach(cfg => {
            const lineData = data.filter(cfg.filter).sort((a,b)=>a.game - b.game);
            
            svg.append("path").datum(lineData)
                .attr("fill", "none").attr("stroke", cfg.color).attr("stroke-width", 3).attr("stroke-dasharray", cfg.dash).attr("d", line);

            const safeClass = cfg.name.replace(/[^A-Za-z0-9]/g, '');

            svg.selectAll(".node-matrix-" + safeClass)
                .data(lineData).enter().append("circle")
                .attr("cx", d => x("Game " + d.game))
                .attr("cy", d => y(d.winrate))
                .attr("r", 5).attr("fill", cfg.color).attr("stroke", strokeColor).attr("stroke-width", 2)
                .on("mouseover", function(event, d) {
                    d3.select(this).attr("r", 8);
                    tooltip.style("opacity", 1).html(`<b>${cfg.name}</b><br/>Game ${d.game}<br/>Winrate: ${d.winrate.toFixed(2)}%<br/>Partidas: ${d.total_games}`)
                        .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 28) + "px");
                })
                .on("mouseout", function() { d3.select(this).attr("r", 5); tooltip.style("opacity", 0); });
                
            if(lineData.length > 0) {
                let last = lineData[lineData.length - 1];
                svg.append("text").attr("x", width + 10).attr("y", y(last.winrate) + 4)
                    .text(cfg.name).style("fill", cfg.color).style("font-weight", "bold").style("font-size", "12px");
            }
        });
    }

    // -----------------------------------------------------------------
    // VIS 1.2: EFECTO FEARLESS
    // -----------------------------------------------------------------
    updateFearlessChart(data) {
        d3.select("#fearless-chart").selectAll("*").remove();

        if (data.length === 0 || this.currentFormat === "Contexto_Bo1") {
            d3.select("#fearless-chart").html("<p style='padding:20px; color:#999'>En formato Bo1 (Mejor de 1) no hay múltiples partidas.</p>");
            return;
        }

        const margin = { top: 40, right: 150, bottom: 50, left: 60 };
        const width = 950 - margin.left - margin.right;
        const height = 300 - margin.top - margin.bottom;

        const svg = d3.select("#fearless-chart").append("svg")
            .attr("width", width + margin.left + margin.right)
            .attr("height", height + margin.top + margin.bottom)
            .append("g").attr("transform", `translate(${margin.left},${margin.top})`);

        const games = [...new Set(data.map(d => d.game))].sort((a,b)=>a-b);
        const x = d3.scalePoint().domain(games.map(g => "Game " + g)).range([0, width]);
        const y = d3.scaleLinear().domain([40, 60]).nice().range([height, 0]); 

        svg.append("g").attr("class", "axis").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x));
        svg.append("g").attr("class", "axis").call(d3.axisLeft(y).tickFormat(d => d + "%"));
        
        svg.append("line").attr("x1", 0).attr("x2", width).attr("y1", y(50)).attr("y2", y(50))
            .attr("stroke", this.getTextColor()).attr("stroke-dasharray", "4,4").attr("opacity", 0.5);

        const line = d3.line().x(d => x("Game " + d.game)).y(d => y(d.winrate)).curve(d3.curveMonotoneX);

        const configs = [
            { name: "First Pick", data: data.filter(d => d.firstPick === 1).sort((a,b)=>a.game - b.game), color: "#27ae60" },
            { name: "Second Pick (Counter)", data: data.filter(d => d.firstPick === 0).sort((a,b)=>a.game - b.game), color: "#8e44ad" }
        ];

        const strokeColor = this.getChartStroke();
        const tooltip = this.tooltip;

        configs.forEach(cfg => {
            svg.append("path").datum(cfg.data)
                .attr("fill", "none").attr("stroke", cfg.color).attr("stroke-width", 3).attr("d", line);

            const safeClass = cfg.name.replace(/[^A-Za-z0-9]/g, '');

            svg.selectAll(".node-" + safeClass)
                .data(cfg.data).enter().append("circle")
                .attr("cx", d => x("Game " + d.game))
                .attr("cy", d => y(d.winrate))
                .attr("r", 6).attr("fill", cfg.color).attr("stroke", strokeColor).attr("stroke-width", 2)
                .on("mouseover", function(event, d) {
                    d3.select(this).attr("r", 8);
                    tooltip.style("opacity", 1).html(`<b>${cfg.name}</b><br/>Game ${d.game}<br/>Winrate: ${d.winrate.toFixed(2)}%<br/>Partidas: ${d.total_games}`)
                        .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 28) + "px");
                })
                .on("mouseout", function() { d3.select(this).attr("r", 6); tooltip.style("opacity", 0); });
                
            if(cfg.data.length > 0) {
                let last = cfg.data[cfg.data.length - 1];
                svg.append("text").attr("x", width + 10).attr("y", y(last.winrate) + 4)
                    .text(cfg.name).style("fill", cfg.color).style("font-weight", "bold").style("font-size", "14px");
            }
        });
    }
}

// Inicializar Sección 1
const section1 = new Section1();
section1.init();
