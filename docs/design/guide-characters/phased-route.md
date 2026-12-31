# Mi ruta en siete fases

La bienvenida comprende las fases 1 a 3. El jugador elige acompañante, ubica la finca y prepara su primer lote. Finca y Lotes tienen tres pasos cada una. Al terminar Lotes, la bienvenida se cierra y queda fuera del repaso, incluso al cambiar de finca. Los puntos se muestran solo en fases con varios pasos. El contador de selección identifica el retrato mostrado entre cinco opciones. El título celeste y el contador van en la esquina superior derecha. Las píldoras de progreso usan azul petróleo opaco #153a46 y números naranja neón #ff682f. El encabezado de Mi ruta usa 10 px en peso normal, con el contador a su derecha.

El retrato ocupa el espacio disponible debajo del diálogo en móvil. El acompañante también aparece junto al mapa, al editar y durante los cinco pasos de Siembra. El menú de gestión permite cambiarlo sin borrar datos. Las tarjetas conservan las ilustraciones del juego y los controles de navegación. El contador de cada tarjeta indica la posición visible. El lanzador resume los pasos completados.

Al tocar el lote señalado o usar Abrir lote se muestra su menú de primer plano. Modificar área permite arrastrar las esquinas y ver el área actual. Solo Guardar lote confirma esta práctica, incluso si el jugador conserva las medidas. Cancelar vuelve a la explicación. La ficha calcula el área y la extensión a partir del contorno guardado, en los ejes de la finca.

Ir a Siembra abre la misión 4, la primera en la barra de juego. El jugador elige el lote, pulsa Iniciar siembra y confirma el cultivo y el método. La guía vuelve al cultivo registrado para consultar Ver estado. Cerrar esa ficha da paso al cierre de la misión. Los registros históricos siguen siendo válidos aunque ya no haya cultivo activo.

En la misión 5 el jugador toca la siembra y confirma la cantidad simulada. Luego abre la casa en el mapa, comprueba el peso guardado en Almacenamiento y evalúa el mercado. El margen parcial descuenta la cosecha y el transporte del ingreso estimado. Conservar y reservar son decisiones distintas. La reserva deja el producto en bodega.

En la misión 6 el jugador ubica los corrales y entra en primer plano para alimentar y registrar leche, res, huevos, pollo y cerdo. La misión 7 se abre desde la casa y termina con la instalación de captación de lluvia o energía solar. El repaso muestra los registros sin repetir las operaciones.

El botón de información abre una burbuja amarilla con el resumen de la finca y una aclaración sobre la huella estimada. La altura de las tarjetas se adapta al contenido y los textos largos se paginan sin completar acciones.

## Ilustraciones y procedencia

Se utilizó la herramienta integrada image_gen, en modo edición y con transparencia alfa. Cada primera referencia fue la lámina anterior del personaje y la segunda jacinto-v3.webp como referencia de estilo. No se modificó Jacinto ni se borraron las láminas previas. La conversión a WebP conserva las cuatro poses y la transparencia sin recortes ni retoques. Los SVG eligen un cuadrante para el diálogo y para la miniatura del menú.

Archivos finales, relativos a la raíz del repositorio:

| Personaje | Archivo | Bytes |
| --- | --- | --- |
| Isidro | apps/web/public/land/guides/isidro-animated-v2.webp | 313348 |
| Aurelio | apps/web/public/land/guides/aurelio-animated-v2.webp | 295814 |
| Benicio | apps/web/public/land/guides/benicio-animated-v2.webp | 312474 |
| Elías | apps/web/public/land/guides/elias-animated-v2.webp | 272884 |

Prompt común utilizado, con {name} e {identity} sustituidos por los valores de la tabla inferior:

```text
Use case: style-transfer. Edit target: FIRST attached sprite sheet, {name}. Style reference ONLY: SECOND sheet, Don Jacinto. Restyle all four portraits of FIRST character into the SAME appealing softly rounded ANIMATED 3D family farming game style as Jacinto, more overtly animated with simplified flowing facial planes, slightly larger kind expressive eyes, sculpted soft cheeks and brows and gentle endearing smile; avoid photorealism, fine skin pores, deep harsh wrinkles, realistic photography, uncanny face. {identity} Preserve distinct recognizable identity rather than copying Jacinto. Preserve straw hat/navy band, sky-blue rolled-sleeve shirt, navy overalls, original muted terracotta neckerchief and specified accessories. EXACT SAME four waist-up poses and layout: strict equal 2x2 grid; top-left welcome open hand at side without foreshortening, top-right explaining index finger beside shoulder, bottom-left both hands holding soil and small seedling, bottom-right modest thumbs up. Four consistent matching frontal camera and character scale, whole hats and all hands INSIDE each quadrant with generous transparent margins and waist baseline, no touching or overlapping cells. Genuine transparent alpha background, no checkerboard, no color backdrop, no text, no borders, no scenery. Balanced warm frontal lighting under hat. Polished coherent stylized game character as a unified sculpted figure, not parts attached. Do not alter pose order, clothes, scarf color, bag identity or number of characters.
```

| name | identity |
| --- | --- |
| isidro | Keep his Indigenous Colombian identity, warm medium-brown skin, long swept gray-black hair, clean-shaven face, and black-and-white woven Wayuu mochila with geometric strap. |
| aurelio | Keep his broad stocky build, rounded light tan face, short silver hair, thick white moustache, and brown leather satchel. |
| benicio | Keep his Afro-Colombian identity, deep brown skin, rounded friendly face, short curly gray hair and close white chin beard. Absolutely NO bag and NO cross-body strap. |
| elias | Keep his lean build, elongated tan face, silver eyebrows, neatly shaped full white beard, and original olive canvas satchel. |

La voz sigue siendo opcional y utiliza speechSynthesis del navegador. Son ilustraciones con poses y movimiento suave de interfaz, no modelos esqueléticos ni sincronización labial.

## Verificación

La prueba local usa partidas separadas de la habitual. El parámetro recorrido=practica aísla la edición y siembra de la partida recorrido=demo. El modo de prueba solo está disponible en hosts locales.

## Recorrido en la ventana de 347 × 511

Con Don Isidro se comprobó que cancelar devuelve el lote de 400 m² al paso 2/3. Al arrastrar una esquina y guardar, el lote quedó en 487,65 m². La misma superficie apareció al sembrar café con plántula y consultar Ver estado. El campo opcional de medida ocupa una fila con su botón y la ficha abierta midió 427 px sin desplazamiento. Esta partida ya tenía paneles solares al cambiar el orden de las misiones. Con la nueva ruta se cosecharon 50 kg simulados de café. Se comprobó la bodega, se eligió conservar la cosecha y se registró la primera ordeñada en el establo.

En la versión previa de la partida con Don Aurelio se probó captación de lluvia y se registraron leche, res, huevos, pollo y cerdo. El mapa mostró avisos intermitentes al cargar imágenes satelitales externas de alta resolución.
