# Siguiente fase de Symmetry Land y personaje guía

Propuesta de diseño basada en las cuatro tandas de referencias del usuario y el estado del visor publicado en el PR #70. Este documento conserva el plan inicial de Don Jacinto; la entrega actual de cinco guías y primeras producciones se describe en [Guías seleccionables](design/guide-characters/README.md). Las ampliaciones de economía, inventario y cultivos siguen siendo propuestas.

El usuario eligió una persona del campo colombiano, cercana y con estilo 3D animado, aprobó el nombre **Don Jacinto** y pidió envejecerlo a unos 60–70 años. La versión local representa aproximadamente 68 años, con canas, bigote y líneas de expresión suaves.

## Cómo se articulan las mejoras

El recorrido conecta territorio, insumos, siembra, cuidado, cosecha, almacenamiento y decisiones futuras. Cada selección del mapa abre una ficha que responde qué es, en qué estado está y qué se puede hacer ahora. El personaje acompaña ese mismo recorrido, con información del objeto y la finca seleccionados.

| Momento | Mejora tomada de las referencias | Adaptación a Symmetry | Qué hace Don Jacinto |
| --- | --- | --- | --- |
| Entrar y elegir finca | Consultor con instrucciones en contexto | Continuar desde el progreso guardado, con ayuda opcional | Da la bienvenida una vez y reconoce lo ya construido |
| Ubicar el territorio | Escena 3D con selección y acciones junto al objeto | Conservar terreno geográfico, borde naranja, cuadrícula y modelos propios | Invita a revisar ubicación, dimensiones y entorno antes de confirmar |
| Revisar un lote | Ficha con nombre, área, cultivo, fase y botón principal | Resumen corto y detalles desplegables. Evitar el texto truncado y la pantalla permanentemente cubierta | Explica el siguiente paso disponible para ese lote |
| Elegir cultivo | Tarjetas comparativas con ilustración y ciclo | Comparar los diez cultivos existentes. Mostrar datos disponibles y señalar los que faltan | Ayuda a interpretar la comparación y a consultar detalles |
| Preparar la siembra | Cantidad de insumo, superficie y costo antes de confirmar | Distinguir semillas, plántulas y esquejes; sus cantidades y unidades necesitan reglas propias | Resume qué se registrará o consumirá antes de confirmar |
| Cuidar recursos | Mejoras con requisitos y efectos visibles | Suelo, agua, energía y bienestar animal; cada mejora explica su función | Relaciona la acción con un aprendizaje y los datos que conviene registrar |
| Cosechar | Estado de cosecha y selección de equipo | Presentar registros o estimaciones como tales. Las herramientas deben tener capacidad y disponibilidad definidas | Explica qué falta o acompaña la confirmación de la cosecha |
| Guardar y despachar | Silo y mercado conectados | Inventario por finca y movimientos consistentes de entrada y salida | Indica qué entró al silo y qué existencias se pueden utilizar |
| Desbloquear opciones | Árbol de investigación | Requisitos basados en acciones y aprendizaje. Mantener pocas rutas comprensibles | Presenta la siguiente posibilidad y explica sus requisitos |
| Revisar impacto | Comparaciones y resúmenes de resultados | Separar logros del juego, actividades registradas y estimaciones climáticas | Explica qué se conoce y qué datos faltan, sin inventar ahorros o CO₂ |

Los diez cultivos actualmente definidos son aguacate, banano, cacao, café, cítricos, mango, maracuyá, piña, plátano y uchuva. Sus ciclos actuales son orientativos y no se sustituyen por los segundos o minutos de las referencias.

## Personaje propuesto: Don Jacinto

**Papel.** Guía de campo del universo Symmetry, que habla directamente al jugador. Un avatar personalizable del jugador puede estudiarse después como una función independiente.

**Personalidad.** Paciente, observador y práctico. Celebra avances concretos, hace preguntas sencillas y explica los errores con una salida clara. Su vínculo con el clima aparece en decisiones del recorrido, no en discursos repetitivos.

**Voz escrita.** Español cercano y comprensible, sin exagerar acentos ni convertir la identidad campesina en una caricatura. Usa mensajes de una o dos frases y una sola acción principal. La voz sonora, si se incorpora después, sería opcional y con el mismo texto disponible.

**Aspecto explorado.** Persona adulta de piel morena, cabello oscuro, sombrero tejido, camisa celeste, ropa de trabajo azul profunda, detalle terracota, bolso oliva y botas de uso diario. Rostro amable, ojos naturales y sonrisa suave. Superficies continuas, bordes redondeados y materiales mate, con tela, tejido y cuero reconocibles.

![Don Jacinto mayor, versión 2](design/sami/concept-elder-v2.png)

La lámina es una imagen conceptual. No acredita la existencia de un archivo GLB, un rig o animaciones terminadas.

## Integración con la guía existente

- **Entrada de medio cuerpo desde abajo.** Por corrección expresa del usuario, las figuras de finca, siembra y recursos permanecen en sus recuadros. Don Jacinto aparece en una escena independiente, en primer plano desde el borde inferior, mientras explica. Se retira al continuar para permitir la acción en el mapa.
- **Ayuda ligada a hechos del juego.** Responde al guardado correcto de una finca, un lote o una siembra y al registro de una mejora. Abrir un menú no basta para felicitar por una acción completada.
- **Foco en el mapa.** Reutiliza el objetivo geográfico de la guía y destaca el control necesario para el paso. Evita flechas gigantes o varios puntos compitiendo por atención.
- **Interrupciones limitadas.** Aparece al entrar a un paso nuevo o cuando el jugador pide ayuda. Se puede minimizar y recuperar. Durante la colocación o un diálogo operativo acompaña sin tapar los controles.
- **Errores útiles.** Si guardar falla, prioriza explicar el problema y una acción para resolverlo. No anuncia que el avance quedó guardado mientras exista un error de almacenamiento.
- **Contexto por finca.** Retoma las misiones de la finca activa. Reconoce los avances anteriores y no obliga a repetir un tutorial completo en cada visita.

## Ejemplos de intervención

| Disparador | Texto propuesto | Acción |
| --- | --- | --- |
| Primera visita | «Hola, soy Don Jacinto. Vamos a darle forma a tu finca, paso a paso.» | Empezar mi ruta |
| Elegir ubicación | «Miremos dónde ubicarla. Revisa el terreno y su entorno antes de confirmar.» | Ubicar mi finca |
| Territorio guardado | «Ya tenemos el territorio. Ahora vamos a preparar un espacio para la primera siembra.» | Añadir mi primer lote |
| Lote creado | «Este lote tiene espacio para una nueva historia. Comparemos los cultivos y sus tiempos aproximados.» | Elegir mi siembra |
| Registro de siembra confirmado | «La siembra quedó registrada. Aquí podrás revisar su fecha, su método y el avance estimado.» | Ver estado |
| Mejora de agua registrada | «La mejora ya está en tu finca. Registrar cuánta agua recoge y cómo la usas nos ayudará a evaluar su aporte.» | Revisar recursos |
| Ayuda solicitada tras un error de guardado | «El navegador no pudo guardar este cambio. Revisemos el aviso antes de continuar.» | Revisar aviso |
| Tres misiones completadas | «Tu finca ya está en marcha. Podemos revisar tus decisiones y seguir aprendiendo con ella.» | Ver mi finca |

Las acciones de las tres misiones ya tienen puntos de integración en `land-missions.ts`, `land-guide.tsx` y `land-guide-map.ts`. Los ejemplos posteriores de cosecha, silo y economía requieren sus propios eventos y reglas antes de convertirse en mensajes del juego.

## Gestos y rendimiento

La integración local utiliza cuatro imágenes transparentes de aspecto 3D: bienvenida, explicación, siembra y celebración. Los gestos cambian según la misión; una transición breve lo hace entrar desde abajo. No se añade otro visor WebGL. La voz es opcional, utiliza las voces disponibles en el navegador y se detiene al cerrar la escena o cambiar de pestaña.

Una fase posterior puede producir un modelo original con rig facial y corporal, parpadeo, respiración suave, asentimiento y gestos breves al explicar o celebrar. Las animaciones se reproducen cuando aportan información. La preferencia de movimiento reducido debe respetarse y las pestañas ocultas no deben mantener animaciones activas.

La integración se comprobará con el mapa 3D activo y en un teléfono físico antes de atribuirle un rendimiento adecuado. La validación anterior de tamaños no equivale a esa medición.

## Reglas para la próxima economía e inventario

- Mostrar siempre finca, concepto, cantidad, unidad y resultado antes de una operación.
- Mantener el stock y sus movimientos como fuente única para comprar, sembrar, almacenar y vender.
- Definir unidades para cada método de siembra. Las plántulas y los esquejes no se tratan automáticamente como sacos de semillas.
- Presentar precios de juego como simulados. Un mercado real necesitaría datos con fuente, fecha y actualización.
- Definir capacidad, costo y rendimiento de herramientas antes de mostrarlos como resultados calculados.
- Mostrar los requisitos de una mejora y una explicación cuando una acción esté bloqueada.
- Conservar los tiempos agrícolas aproximados escogidos por el usuario.
- Mantener separados el saldo del juego, los logros de aprendizaje y las estimaciones de impacto.
- Planificar cuentas y persistencia compartida antes de habilitar intercambios entre jugadores. El guardado actual en el navegador no aporta esa sincronización.

## Orden propuesto de trabajo

1. Revisar la versión mayor de Don Jacinto y los textos de las tres misiones existentes.
2. Comprobar la escena independiente desde abajo, conservando las ilustraciones de las tarjetas y las acciones sobre el mapa.
3. Mejorar ficha de lote y comparación de cultivos, aprovechando los datos ya registrados.
4. Diseñar y validar juntos las reglas de semillas, cantidades, costos e inventario por finca.
5. Conectar cosecha, silo y operaciones económicas.
6. Añadir mejoras y progresión por aprendizaje. Desarrollar después el avatar 3D animado completo si las primeras pruebas justifican su costo visual y técnico.

## Lo que se descarta de las referencias

No se trasladan anuncios invasivos, presión constante por caducidad, bloqueos solo por espera, crecimiento instantáneo vendido, paneles largos que tapan el mapa ni cifras agronómicas o económicas copiadas sin validación. Las mejoras deben mantener legible el terreno y comprensible cada decisión.
