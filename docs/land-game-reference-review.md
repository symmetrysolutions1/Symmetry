# Referencias de juego para Symmetry Land

Revisión de las cuatro tandas de imágenes aportadas por el usuario. La barra inferior se publicó con el PR #70. El resto de este documento es una propuesta de producto, no una lista de funciones terminadas. La articulación de la próxima fase y el personaje guía se desarrollan en [el plan de siguiente fase](land-next-phase-and-guide-character.md).

## Dirección

El mapa permanece como escenario principal. Una selección responde siempre a tres preguntas: qué objeto es, en qué estado está y qué acción se puede realizar ahora. La profundidad aparece al pedir detalles, sin cubrir permanentemente el terreno.

Se conserva la identidad existente: fondos azul noche, celestes en navegación e información, naranja en la acción principal, verdes en vegetación y progreso. Las casas mantienen celestes y techos terracota. Las imágenes, iconos y modelos deben ser propios de Symmetry.

## Qué aprovechar y cómo adaptarlo

| Referencia | Qué aporta | Adaptación a Symmetry | Alcance |
| --- | --- | --- | --- |
| Estado del cultivo y cosecha | Identidad del lote, superficie, fase y una acción destacada | Encabezado con finca, lote, render propio, cultivo y área. Resumen corto con ciclo estimado y siguiente acción. Datos secundarios desplegables | Siguiente mejora de la ficha existente |
| Consultor y flecha tutorial | Enseña una acción dentro del contexto | Mi ruta de finca muestra un mensaje a la vez y señala la finca o el lote correcto. Resaltar solo el control necesario y retirar la ayuda al completar el paso | Aprovecha la guía y el foco geográfico existentes |
| Tarjetas comparativas de cultivos | Permite elegir antes de comprometer recursos | Comparar los cultivos ya definidos por ciclo orientativo, método de siembra e información de manejo respaldada. Añadir un acceso a detalles, evitando columnas truncadas | Propuesta |
| Siembra con cantidad de semilla | Conecta superficie e insumos | Área en m² y ha, existencias y cantidad a utilizar. Una estimación kg/ha requiere una ficha agronómica por variedad y método, con fuente y supuestos | Propuesta con datos pendientes |
| Cosecha y maquinaria | Explica recursos y capacidad de trabajo | Elegir herramienta o equipo, cantidad y capacidad definida por la simulación. Explicar por qué una acción no está disponible antes de deshabilitarla | Propuesta |
| Silo y mercado | Da continuidad entre producir, almacenar y utilizar o vender | Inventario por finca: entradas de cosecha, salidas, existencias y unidades. Capacidad y límites deben corresponder a reglas implementadas | Propuesta, requiere completar el modelo de existencias |
| Comprar y vender | Separa dos tareas y muestra el total antes de confirmar | Pestañas claras, cantidad, unidad y resumen de la operación. Si se añade economía de juego, identificar sus precios como simulados | Propuesta |
| Investigación con requisitos | Hace visible la progresión | Rutas cortas de aprendizaje y mejoras: suelo, agua, energía, almacenamiento y bienestar animal. Cada tarjeta explica requisito, efecto y estado | Propuesta |
| Escena 3D isométrica final | Construcciones reconocibles y controles en contexto | Reforzar siluetas, iluminación, contacto con el suelo y acciones junto al objeto seleccionado. Mantener el visor geográfico y los modelos propios | Dirección visual |
| Barra de navegación inferior | Libera la zona superior del mapa | Tu finca, Siembra y Recursos conservan el progreso por pasos en una sola franja inferior opaca | Implementado en este ajuste |

## Qué no trasladar directamente

- Paneles casi a pantalla completa con mapas oscuros permanentemente detrás. La vista normal debe permitir entender el terreno mientras se decide.
- Maduración instantánea, multiplicadores vendidos y bloqueos basados únicamente en horas de espera. Los ciclos agrícolas aproximados ya elegidos por el usuario se mantienen.
- Anuncios, recompensas invasivas, exceso de monedas o presión continua por pérdidas. La progresión debe apoyar el aprendizaje.
- Tablas extensas con texto cortado. En móvil, cada tarjeta presenta primero una decisión y pocos datos comparables.
- Rendimientos, dosis, pH, demanda de agua o porcentajes de idoneidad copiados de las capturas. Son datos de otro juego y no están validados para los cultivos y terrenos de Symmetry.
- Precios y gráficas presentados como mercado real sin una fuente, fecha y sistema de actualización. Un historial simulado debe identificarse como tal.
- Operaciones entre jugadores o cotizaciones en vivo apoyadas solo en el almacenamiento local del navegador. Estas funciones requieren backend, cuentas y sincronización.
- Reconocer una mejora como beneficio climático verificado solo por instalarla. Una decisión del juego, un registro de actividad y una estimación de emisiones son conceptos distintos.

## Recorrido propuesto

1. **Tu finca.** Delimitar el territorio, reconocer el paisaje y ubicar el primer lote. La guía apunta al lugar y confirma cada acción realizada.
2. **Siembra.** Comparar cultivos, registrar método y fecha, revisar los insumos y confirmar. La ficha muestra el avance estimado sin convertirlo en una garantía de cosecha real.
3. **Recursos.** Elegir una práctica o mejora, registrar su uso y explicar qué información permite evaluar. Instalar captación de lluvia no representa por sí mismo un volumen de agua ahorrado.
4. **Cosecha e inventario.** Registrar producción, almacenarla por finca y usar o despachar existencias. Unidades y movimientos deben coincidir en todos los paneles.
5. **Aprendizaje e impacto.** Desbloquear nuevas opciones por acciones comprendidas y completadas. Mostrar el historial de decisiones y los datos necesarios para estimar impacto en un período.

Las primeras tres etiquetas de la barra siguen siendo las tres misiones. Silo, mercado e investigación no se añaden como nuevas pestañas principales en esta iteración. Pueden aparecer después como accesos dentro de sus módulos correspondientes.

## Próxima implementación recomendada

Primero, mejorar la ficha de lote existente y el selector de cultivos. Después, completar el inventario por finca y el flujo de cosecha al silo. Finalmente, añadir la progresión de mejoras. La economía y las funciones sociales quedan para una fase posterior con persistencia compartida.

La estructura actual de estado de siembra ya incluye superficie, fecha, método, tamaño inicial, fertilizante y ciclo estimado. Conviene reorganizar esa información antes de crear paneles paralelos. Los indicadores nuevos deben mostrar “sin registrar” o “sin estimación” cuando falten datos.

## Cambio actual de interfaz

La navegación de misiones pasa de la parte superior a una franja inferior opaca de 12 px de altura visual. Cada botón amplía su zona táctil hacia arriba, hasta 44 px, sin hacer gruesa la barra. En pantallas muy estrechas se conservan las etiquetas y el progreso visual, y los conteos completos quedan en las etiquetas accesibles.

Los textos de fuentes dejan de ocupar la franja central. Permanecen accesibles desde el botón de información del mapa. Los controles de edición y el dock reservan espacio para la nueva barra.

Esta revisión de referencias no implica un despliegue ni sustituye la comprobación visual de los nuevos tamaños.
