# Visualización de Datos

Este repositorio contiene la visualización interactiva y el pipeline de datos (ETL) desarrollados para analizar el parte del metajuego competitivo de League of Legends en la temporada 2026.

## Estructura del Proyecto

El proyecto incluye tanto la visualización front-end como el motor de análisis de datos back-end.

*   `index.html`: Punto de entrada de la visualización web (Dashboard).
*   `css/`: Hojas de estilo estructuradas para el dashboard.
*   `js/`: Lógica de visualización en D3.js (dividida en secciones modulares).
*   `export/`: Carpeta con los conjuntos de datos en formato CSV ya procesados y listos para ser consumidos por el dashboard.
*   `src/`: Código fuente de la canalización de datos (ETL) en Python. Transforma los datos en bruto (`data/`) en los archivos optimizados de la carpeta `export/`.
*   `data/`: (Opcional en despliegue) Carpeta para almacenar los datasets crudos originales si se desea re-ejecutar la ETL.

## Tecnologías Utilizadas

*   **Front-end:** HTML5, CSS3 Vanilla, JavaScript (ES6+).
*   **Visualización de Datos:** D3.js (v7).
*   **Pipeline de Datos (ETL):** Python 3, Pandas, Numpy.

## Ejecución de la Visualización (Local)

Al tratarse de archivos estáticos que utilizan D3.js para cargar CSVs locales de forma asíncrona, necesitas servir los archivos a través de un servidor HTTP local para evitar problemas de políticas de seguridad del navegador (CORS).

1. Abre una terminal en la raíz de este proyecto.
2. Ejecuta un servidor local. Si tienes Python instalado, puedes usar:
   ```bash
   python -m http.server 8000
   ```
3. Abre tu navegador web y navega a `http://localhost:8000`.