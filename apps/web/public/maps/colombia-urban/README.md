# Perímetros urbanos de Colombia

Fuente pública: DANE, Marco Geoestadístico Nacional 2025, capa 305 de cabeceras municipales y centros poblados.

https://geoportal.dane.gov.co/mparcgis/rest/services/Divipola/Serv_DIVIPOLA_MGN_2025/FeatureServer/305

La descarga contiene 8.420 entidades, 1.104 cabeceras y 7.316 centros poblados. La cantidad se compara con el servicio de origen al generar los archivos. Son zonas geoestadísticas, no límites catastrales ni una identificación en tiempo real de cada techo. No se usa la superficie completa del municipio como superficie urbana.

Los archivos se dividen por departamento. El visor solicita los departamentos que intersectan las teselas o el encuadre, con un máximo de tres descargas simultáneas y seis departamentos retenidos en memoria. El gris y el recorte satelital usan los mismos perímetros. Parques, cultivos, bosques, agua y las fincas se mantienen en capas superiores.

Las geometrías se solicitan en EPSG:4326 con cinco decimales y simplificación de 0,00006 grados, aproximadamente siete metros en Colombia. El mapa conserva además las manzanas y los techos planos de OpenStreetMap / OpenFreeMap. Las expansiones posteriores a la fuente o los edificios no registrados pueden requerir correcciones adicionales.

El follaje que se conserva dentro del recorte satelital usa el mismo tratamiento visual que Cali. Es una clasificación visual aproximada, no un inventario certificado de árboles. El inventario de árboles notables de Cali sigue siendo una capa independiente.

Para regenerar la captura nacional, ejecutar `node scripts/generate-land-urban-areas.mjs` desde la raíz del repositorio. El proceso valida las geometrías y la cantidad nacional antes de escribir los archivos. La atribución DANE MGN 2025 está incluida en el visor.
