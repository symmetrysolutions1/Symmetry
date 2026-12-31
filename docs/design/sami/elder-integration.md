# Don Jacinto mayor: integración local para revisión

La versión actual incorpora cinco guías seleccionables y el capítulo de primeras producciones animales. Su especificación y recursos están en [Guías seleccionables](../guide-characters/README.md). Este documento conserva la procedencia de la integración inicial de Don Jacinto.

El personaje conserva su apariencia de 60–70 años. Se propone el nombre Don Jacinto tras la petición de sustituir Sami. Los recuadros conservan sus imágenes de finca, siembra y recursos. El personaje aparece aparte, de medio cuerpo desde abajo, explica el paso y se aparta al continuar.

## Ajustes del diálogo y nueva siembra

El diálogo conserva solo voz, acción principal y cierre por la × o Escape. Se retiraron Ahora sigo yo y Minimizar la guía. El nombre y la acción usan el naranja del tema Symmetry. Nueva siembra permite escoger cultivo y método sin pedir la longitud inicial; sus opciones se distribuyen en tres columnas y el panel aprovecha la altura disponible. Los datos de medidas ya guardados y la edición del estado del cultivo se conservan.

Las cuatro nuevas personas con mochila Wayuu en blanco y negro son conceptos mostrados únicamente en el chat. No se incorporaron ni sustituyeron los recursos activos del personaje.

## Recursos visuales

Se usó la herramienta integrada `image_gen` para editar el concepto original. Los cuatro recursos transparentes de ejecución están en `apps/web/public/land/sami/`: `welcome.webp`, `point.webp`, `plant.webp` y `celebrate.webp`. Cada uno tiene 768 px de ancho y pesa aproximadamente 95–118 kB; juntos pesan unos 421 kB. Se optimizó su codificación para la web, conservando la transparencia.

Son imágenes de aspecto 3D con poses distintas y transiciones CSS. Esta entrega no incluye un modelo GLB, rig facial ni sincronización de labios. El concepto original se conserva y la versión mayor está guardada como `concept-elder-v2.png`.

## Comportamiento

- Presentación inicial de Don Jacinto, incluso para jugadores que ya conocían la guía anterior.
- Mensajes ligados a los siete pasos de las tres misiones y al progreso de la finca seleccionada.
- Gestos de bienvenida, explicación, siembra y celebración.
- Prioridad al error de guardado: nunca felicita por un cambio que el navegador no pudo guardar.
- Botón Hablar con Don Jacinto para recuperar la explicación; cierre, Escape y minimización disponibles.
- Continuar invoca la acción real de la misión. La aparición del personaje no completa misiones por sí misma.
- Voz opcional con Web Speech, en español según las voces disponibles en el navegador. No se garantiza un timbre determinado. El texto permanece visible y no hay reproducción automática.
- El audio propio se detiene al cerrar la explicación y al ocultar la pestaña. La preferencia de movimiento reducido desactiva las transiciones del personaje.
- `guide.samiSeen` registra la presentación sin borrar fincas ni modificar los logros anteriores.

### Coordinación con la ruta

El editor activo tiene prioridad: la tarjeta y el personaje se retiran mientras se ubica o se configura un elemento. Las explicaciones automáticas dependen de hitos guardados, no de abrir o cancelar menús. `guide.explainedSteps` conserva los hitos ya escuchados por finca tras recargar. El botón para hablar permite volver a una explicación. Los nombres de archivo y `samiSeen` se conservan por compatibilidad.

## Validación local

En esta revisión pasaron las 20 pruebas de Land, TypeScript, ESLint y la comprobación de diferencias. La integración previa también pasó `pnpm build:web`.

En Chrome con un perfil temporal se completó el recorrido mediante los controles reales: crear finca, añadir lote, elegir Café, registrar una semilla de 4 mm e instalar captación de lluvia. Se comprobaron los tres logros, la persistencia tras recargar y la conservación de la ilustración de siembra dentro de su tarjeta. Se revisaron bienvenida, explicación, siembra, recursos y celebración.

En la revisión Don Jacinto se verificó cancelar y retomar la instalación sin una explicación repetida, la ausencia de la tarjeta durante la instalación y la persistencia de las explicaciones cerradas tras recargar. Se usó movimiento reducido para medir la geometría final, independientemente del avance de las animaciones en Chrome sin ventana.

Se comprobaron los límites de la escena y la visibilidad de la acción en escritorio 1280×800, móvil emulado 390×844, panel 600×800, móvil pequeño 320×568 y horizontal 844×390. Las capturas están en la carpeta de outputs del espacio de trabajo, con prefijo `sami-`.

El control de voz se probó con una implementación simulada para verificar inicio, idioma y cancelación sin reproducir sonido durante la prueba. La calidad audible depende de las voces del dispositivo y queda para la revisión del usuario. No se midieron FPS ni se probó un teléfono físico.

Este documento conserva la procedencia de la primera integración. La entrega actual, con cinco guías y sus recursos, está descrita en [Guías seleccionables](../guide-characters/README.md).

## Prompts de edición empleados

### Bienvenida: envejecimiento del concepto original

Edit target: the supplied original Sami character concept sheet. Produce ONE isolated character asset, not a sheet. Age Sami to a clearly elderly 68-year-old Colombian farmer while preserving the recognizable face shape, gentle eyes, friendly personality, woven straw hat with navy band, celeste cotton shirt, navy denim bib overalls, small terracotta neckerchief and olive satchel strap. He has silver-gray wavy hair visible beneath the hat, gray eyebrows, a neatly kept small gray mustache, warm mature smile lines, forehead and eye wrinkles, slightly weathered tan skin. He must visibly read as 65–70, a capable warm elder, not a young person with dyed hair. Preserve polished premium stylized 3D animated game rendering, cohesive natural sculpted forms and matte tactile materials. Waist-up framing from full hat above to lower waist at the bottom, facing viewer, both hands visible: one relaxed hand near chest and the other open in a welcoming explanatory gesture. Keep the entire hat, elbows and all fingers inside the frame, no cropped fingertips. Character fills most of a square frame with a little transparent padding above and on both sides, lower body meets bottom edge for an onscreen guide rising from the bottom. Soft studio lighting and subtle contact shading only on the character. Genuinely TRANSPARENT background with alpha, no white background, no floor, no scenery, no text, no labels, no panels, no logos, no watermark. This image will be an actual in-game guide asset.

### Explicación

Edit the supplied aged Sami game character asset. Keep EXACTLY the same elderly 68-year-old Colombian man, same facial identity, silver wavy hair, small gray mustache, mature wrinkles, straw hat, celeste shirt, navy overalls, terracotta scarf and olive strap, and the same premium softly stylized 3D rendering and matte materials. Change ONLY the gesture and subtle facial expression: Sami is gently explaining a step, smiling reassuringly, with one hand lifting a relaxed index finger next to his shoulder, the other hand relaxed at chest height. No pointing at the viewer. Single waist-up character centered, same approximate scale as reference. Entire hat and both hands fully in frame with a small transparent margin on top and sides, body meets the bottom edge. Genuinely transparent background alpha, no scenery, no floor, no text or graphics. Maintain age 65–70 and realistic elderly facial detail. This is a game sprite asset, not a character sheet.

### Siembra

Edit the supplied aged Sami game character asset. Keep EXACTLY the same elderly 68-year-old Colombian man, facial identity, silver wavy hair, neatly kept gray mustache, wrinkles, woven straw hat, celeste shirt, navy denim bib overalls, terracotta scarf, olive shoulder strap, premium stylized 3D rendering, matte tactile materials and soft light. Change ONLY pose: he warmly explains planting while holding a small healthy green seedling in a compact clump of brown soil between both cupped hands at chest height, looking toward the player with a subtle reassuring smile. Single centered waist-up character. Match camera and approximate scale of reference. Include whole hat, both elbows and hands, with transparent margin above and at sides; waist meets bottom edge. Genuinely transparent alpha background, no scenery, no floor, no labels, no text or decorative graphics. One usable in-game character sprite, not a sheet. He must clearly remain 65–70 years old.

### Celebración

Edit the supplied aged Sami game character asset. Preserve EXACTLY the same elderly 68-year-old Colombian farmer and recognizable face, gray wavy hair and gray mustache, warm tan wrinkled face, woven straw hat, celeste shirt, navy overalls, terracotta neckerchief, olive satchel strap, same premium softly stylized 3D rendering and matte tactile materials. Change ONLY gesture and facial expression: he warmly celebrates a player's completed farm mission with a modest thumbs-up beside his chest and a gentle proud smile, eyes softly relaxed but open; other hand relaxed, no confetti. A reassuring experienced elder, not a surprised young man. One centered waist-up sprite, the whole hat and hands inside frame with transparent margin above and on sides, waist meets bottom edge. Genuinely transparent alpha background. No text, no labels, no scenery, no floor, no graphic decorations. Match reference camera, scale, outfit and age.
