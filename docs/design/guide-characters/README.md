# Guías seleccionables de Symmetry Land

La actualización de **Mi ruta**, sus fases y las nuevas versiones animadas de los cuatro acompañantes están documentadas en [phased-route.md](phased-route.md). Las láminas y verificaciones de esta página describen la entrega anterior y se conservan como referencia.

Orden aprobado: Don Isidro, Don Aurelio, Don Benicio, Don Elías y Don Jacinto.

Se generaron cinco láminas transparentes con la herramienta integrada image_gen. Se convirtieron a WebP sin recortar ni retocar las ilustraciones. Cada archivo mide 1254 × 1254 píxeles y contiene cuatro poses en cuadrantes iguales: bienvenida, explicación, siembra y celebración. El visor muestra un único cuadrante mediante un viewBox SVG y un clipPath; no incorpora otro canvas ni bucle de renderizado.

| Archivo en apps/web/public/land/guides | Accesorio | Tamaño |
| --- | --- | --- |
| isidro.webp | Mochila Wayuu blanca y negra | 312506 bytes |
| jacinto-v3.webp | Bolso de lona oliva original; postura y expresión alineadas al grupo | 275744 bytes |
| benicio.webp | Sin bolso ni correa adicional | 306740 bytes |
| elias.webp | Bolso de lona oliva original | 290204 bytes |
| aurelio.webp | Maletín de cuero café | 322368 bytes |

Los cinco conservan el pañuelo terracota original, camisa celeste, overol azul oscuro y sombrero de paja. Los recursos suman 1507562 bytes; cada selección carga únicamente su lámina, que luego sirve para las cuatro poses.

El selector se muestra en la presentación del primer paso. Las flechas, celestes con borde blanco, permiten avanzar y retroceder en ciclo y admiten las teclas izquierda/derecha. guide.characterId persiste el elegido, incluido el valor inicial aunque el jugador no pulse las flechas. Las partidas anteriores sin selección conservan a Don Jacinto. Nombre, texto de bienvenida, accesibilidad y voz corresponden al personaje seleccionado. La voz es opcional y depende de las voces españolas del navegador; las ilustraciones no son modelos GLB ni tienen sincronización labial.

El diálogo usa nombre naranja más grande, título blanco neón, escucha celeste sin resplandor y acción naranja con texto negro. El editor mantiene prioridad sobre la guía.

## Guardado del recorrido de revisión

Solo en localhost, recorrido=nuevo reinicia symmetry.explore.land.walkthrough.v1 y cambia la dirección a recorrido=demo. Recargar continúa esa prueba. La partida habitual symmetry.explore.land.v2 y el guardado del teléfono permanecen aparte. La prueba parte sin fincas, lotes, animales ni logros.

## Primeras producciones

Después de las tres misiones aparece Continuar con los animales. Se entra al capítulo por decisión del jugador. Se guía la construcción, alimentación y producción de leche, res, huevos, pollo y cerdo. El botón Ordeñar registra una actividad simulada sin vender vacas ni inventar litros. Las otras actividades conservan las ventas simuladas. Los hitos se guardan por finca en animalProduction y requieren la acción real y la alimentación; abrir un corral no los completa. Cada producción requiere un nuevo ciclo de alimento y los duplicados no generan otro hito ni cobro. No se atribuyen cantidades agrícolas, créditos ni ahorros de carbono a estos registros.

Se corrigió la sugerencia de instalación para buscar también a los lados y al norte de la casa cuando un corral no cabe al sur. Se mantienen las comprobaciones de cerramiento, casa, lotes y otras construcciones; la búsqueda está acotada y solo se ejecuta al iniciar la colocación.

## Validación local

- Pasaron las 27 pruebas de Land, TypeScript, ESLint y la compilación de producción `pnpm build:web`.
- En perfiles temporales de Chrome, con el mapa activo, se completó el recorrido desde cero: finca, lote, Café, mejora de recursos, tres corrales, alimentación y primera leche, res, huevos, pollo y cerdo. Se probó tanto en escritorio 1280 × 800 como en móvil emulado 347 × 511.
- Se comprobó el orden y ciclo de los cinco guías, los colores y la ausencia de scroll del diálogo. Las flechas se revisaron sin solapamientos en 347 × 511, 320 × 568, 600 × 800, 800 × 800, 1280 × 800 y 844 × 390.
- Se comprobó que el guía inicial se conserva aunque el jugador no use las flechas, que las cinco producciones sobreviven a una recarga y que reiniciar el recorrido vacía únicamente el guardado de prueba. El guardado habitual se protegió con un registro testigo en la prueba; no se modificó el navegador del teléfono.
- Los informes y capturas se encuentran en los outputs del espacio de trabajo: guide-selection-journey-report.json, guide-mobile-selection-journey-report.json y guide-final-layout-report.json.

La entrega se publica mediante pull request a main. Los enlaces localhost y sus guardados separados se utilizan para revisión local.

## Prompts utilizados

El primer recurso, Isidro, se generó con el mismo diseño de cuadrantes y su identidad como referencia. Su instrucción específica fue conservar la mochila Wayuu y sustituir el pañuelo rojo por el terracota original. Para las otras cuatro variantes se empleó este prompt común, más las instrucciones de identidad y accesorio de la tabla:

```text
Create ONE production game character SPRITE SHEET with EXACTLY FOUR waist-up portraits of the SAME elderly man in a strict equal 2-by-2 grid, on genuine TRANSPARENT alpha background. Every cell is square with identical camera, head height, scale and lower-waist baseline. Whole hats, all elbows and fingers stay inside their OWN cell with transparent margin; no overlapping cells, no lines, no text. Reference1 is the EXACT identity; reference2 gives original wardrobe and scarf color, NOT a face to copy. Preserve individual facial proportions, complexion, gray hair/facial hair and mature age around68. Polished premium softly stylized animated3D game rendering, unified sculpted forms, loving warm direct gaze, relaxed balanced eyebrows, gentle natural smile, detailed matte skin, cloth and yarn. Soft bright frontal fill under hat, no harsh eye shadows, no suspicious sidelong gaze or surprised eyes.
All four cells wear original woven straw hat with navy band, celeste cotton shirt, navy denim bib OVERALLS, small muted TERRACOTTA/BURNT-ORANGE neckerchief matching reference2, NOT bright red.
EXACT quadrants: TOP LEFT welcoming with one gentle open hand and other relaxed at chest; TOP RIGHT gently explaining with relaxed raised index finger beside shoulder and other hand near chest; BOTTOM LEFT BOTH hands cupped together holding a ball of earth and a small healthy green seedling at chest height, pose like reference2; BOTTOM RIGHT quiet celebration with modest thumbs-up beside chest, other hand relaxed. Single square2048x2048 sheet, four matching portraits only, no scenery, floor, text or watermark.
```

Referencias de identidad: las propuestas individuales previamente revisadas en el chat. Para Jacinto se usó la versión de mirada cálida; la referencia de pañuelo y bolso fue apps/web/public/land/sami/plant.webp. No se modificaron ni borraron los conceptos originales.



## Ajustes de presentación y poses

El orden se cambió sin modificar los identificadores guardados: Aurelio es segundo y Jacinto quinto. La elección anterior sigue asociada a la misma persona, incluso para partidas antiguas sin identificador explícito.

El diálogo muestra el nombre naranja con contorno blanco fino y el título blanco neón. La información de avance está arriba a la derecha: ocho puntos enlazados para la ruta inicial y cinco para los animales, con el título del paso actual. Los completados quedan encendidos y el activo tiene un pulso suave, desactivado si se solicita movimiento reducido. Visitar un paso no completa acciones.

Se afinó por dentro la silueta de las flechas y su contorno, conservando exactamente los botones y sus anclajes. Se comprobó el nuevo orden y los estilos en 347 × 511 y el diálogo en seis tamaños: 347 × 511, 320 × 568, 600 × 800, 800 × 800, 1280 × 800 y 844 × 390. Las pruebas de misiones y progresión, TypeScript y ESLint pasaron.

Jacinto v3 es una edición con image_gen de su lámina anterior, usando a Isidro como referencia de postura, cámara y lenguaje facial. Conserva identidad, ropa, pañuelo y bolso originales. El prompt pidió cuatro cuadrantes iguales: bienvenida con mano abierta al costado, índice junto al hombro, plántula sostenida con ambas manos y pulgar arriba. Se pidió postura frontal y expresión contenida iguales al grupo, sin inclinarse ni acercar la mano a la cámara. Una segunda edición pidió eliminar completamente el fondo blanco y cuadriculado conservando las cuatro figuras, con transparencia alfa real. La conversión a WebP conserva el contenido de la imagen. La lámina anterior permanece para comparación.
