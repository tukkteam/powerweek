# Conectar módulos en PowerWeek

Puedes usar un módulo como origen de otro y encadenar varios. Pídelo por voz o escribe en la barra inferior. También puedes hacerlo a mano desde **Añadir módulo → Crear módulo → Conectar con**.

## De repertorio a grabación

Estas capturas corresponden a módulos creados con el asistente en un plan de prueba. Cada columna muestra una tarjeta en el móvil.

| 1. Repertorio                                                       | 2. Ensayo                                                                        | 3. Grabación                                                                  |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ![Cuatro canciones con sus prioridades](images/connected-songs.png) | ![Contadores de ensayo para las cuatro canciones](images/connected-practice.png) | ![Solo Bruma ha alcanzado los veinte minutos](images/connected-recording.png) |

Prueba estas peticiones por separado. Espera a que aparezca cada tarjeta antes de pedir la siguiente.

1. «Crea un módulo Repertorio con una casilla por canción. Bruma tiene dificultad 5, Faro 2 y Sur 3. Usa esas dificultades como prioridad».
2. «Crea un módulo Ensayo conectado a Repertorio. Por cada canción quiero 20 minutos de práctica al día. Recomiéndame qué ensayar según su dificultad y cuánto llevo sin practicarla. Incluye las canciones que añada en el futuro».
3. «Crea un módulo Grabación que se alimente de Ensayo. Una casilla por cada canción que alcance hoy su objetivo de práctica».
4. «Hoy he ensayado Bruma 20 minutos y Faro 5 minutos. Apúntalo en Ensayo».
5. «En Ensayo, ¿qué canción me recomiendas practicar ahora?».
6. «Añade al módulo Repertorio la canción Tarde con prioridad 4».

En un plan nuevo, Bruma pasa a Grabación al alcanzar los 20 minutos. Sur encabeza las recomendaciones pendientes hasta que llega Tarde. Ambas carecen de registros previos y Tarde tiene más prioridad. Si marcas Bruma en Grabación, la casilla de Repertorio conserva su propio estado.

## Tres formas de usar una conexión

| Si quieres…                                        | Elige…                           | Ejemplo                                                                                            |
| -------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------- |
| Una fila por cada elemento del origen              | **Un elemento por cada uno**     | Un contador de práctica por canción o una casilla por cada actividad pendiente de Agenda.          |
| Mostrar algo cuando se cumple una condición        | **Mostrar si hay coincidencias** | Un campo para evaluar la sesión solo al terminar Entreno.                                          |
| Ver un total que se actualiza al cambiar el origen | **Sumar contadores**             | Los minutos de Ensayo de toda la semana. Elige Contador e indica la misma unidad que en el origen. |

Cada fila puede consultar un módulo diferente. Puedes elegir un elemento concreto de otro módulo personal o de Hábitos, filtrar por grupo o estado, exigir una cantidad mínima o una elección concreta. Para cambiar una regla, abre el título de la tarjeta y entra en **Todos los elementos**, incluso si hoy no se muestra ninguna coincidencia.

**Para la compra**, usa la conexión por título con Comidas cuando quieras asociar varios ingredientes a cada plato. Las opciones del menú solo cuentan al elegirlas. Una receta nueva necesita sus propias asociaciones. [Guía de ingredientes](personal-modules.md#ingredient-lists).

## Otro ejemplo con tiempo de trabajo

Crea **Tiempo** con dos contadores diarios en minutos para Diseño y Desarrollo. Luego pide «Crea un módulo semanal Balance conectado a Tiempo. Quiero un único contador de solo lectura que sume los minutos de ambos, con objetivo de 90 minutos». Por último, «Crea un módulo de Cierre diario. Solo quiero ver la casilla Enviar informe cuando Balance alcance su objetivo semanal».

Al registrar 42 minutos de Diseño y 49 de Desarrollo, Balance muestra 91/90 y aparece la casilla de Cierre. Cambia el tiempo de Desarrollo a 40 y la casilla vuelve a ocultarse.

## Qué se conserva y qué se calcula

- Cambiar el nombre, color o posición de una tarjeta y ocultarla mantienen los enlaces. Las filas generadas se identifican por su origen. Dos elementos con el mismo título conservan registros distintos. Si la voz no puede distinguirlos, usa la tarjeta o cambia uno de los nombres.
- Una tarea diaria usa el día seleccionado. Una semanal reúne lo que ocurre de lunes a domingo. La suma semanal de un contador diario incluye cada día. Un valor que ya es semanal cuenta una vez.
- Al priorizar prácticas, PowerWeek suma los días desde el último registro en esa fila y dos puntos por cada nivel de prioridad, de 1 a 5. Consulta hasta 28 días anteriores. Si no encuentra un registro, asigna 29 días. Solo se consulta el historial de los módulos con esa opción activa.
- El origen se consulta en modo lectura. Las casillas, decisiones, notas y contadores propios se guardan en la tarjeta donde los usas. Las sumas se corrigen en el origen. Deshacer se aplica al plan. Para corregir un registro, cámbialo o bórralo en su tarjeta.
- La app impide las conexiones circulares. Si un elemento está vinculado directamente, cambia ese enlace antes de borrarlo. Cuando se elimina un elemento de una lista enlazada entera, desaparece su fila derivada. Si el origen deja de estar disponible, revisa la conexión en **Todos los elementos**.
- Cada tarjeta admite hasta 64 filas visibles. Si se supera el límite, acota los filtros. Un módulo posterior no utiliza una lista incompleta. El máximo es de ocho tarjetas personales por plan, incluidas las ocultas.
- Las conexiones con Notas indican si hay una nota. Su texto queda fuera del enlace. Como en las demás peticiones al asistente, el proveedor del modelo recibe la petición y el plan visible. PowerWeek calcula el progreso y el orden de práctica con los registros guardados sin incluirlos en el mensaje al modelo.

[Contrato técnico y ejemplos en inglés](personal-modules.md#connecting-modules)
