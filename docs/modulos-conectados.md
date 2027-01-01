# Conectar módulos en PowerWeek

Puedes usar un módulo como origen de otro y encadenar varios. Pídelo por voz o escribe en la barra inferior. También puedes hacerlo a mano. Crea y guarda una tarjeta desde **Añadir módulo → Crear módulo**. Al añadirle un elemento, usa **Conectar con** para elegir su origen.

## Un ejercicio con sus propias medidas

Pide «Crea un módulo de práctica de guitarra con tres ejercicios. Escalas en grupos de 2, 3 y 4, improvisar con el metrónomo en los tiempos débiles y avanzar con un cover. Quiero guardar los BPM máximos de los dos primeros ejercicios cada día».

Cada ejercicio ocupa una fila. Si hay espacio, sus propiedades se alinean a la derecha. Si estrechas la tarjeta, pasan debajo del ejercicio. Pulsa **+N** para ver las propiedades que faltan o abre el módulo por el título para consultar todos los nombres e instrucciones.

![Tarjeta ancha con los BPM de cada ejercicio a su derecha](images/properties-row.png)

| Tarjeta de práctica                                                        | Registro e historial                                                                 |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Tres ejercicios y dos medidas asociadas](images/properties-practice.png) | ![Detalle de la medida con los registros de dos días](images/properties-history.png) |

Puedes usar nombres breves como «Escalas» y dejar «Grupos de 2, 3 y 4» en **Detalle**. Si prefieres un nombre concreto, díselo al asistente o edítalo tocando el título del ejercicio. El texto se conserva aunque solo quepa una parte en la tarjeta.

La tarjeta cuenta tres ejercicios. Cada ejercicio tiene su propia casilla. Registrar una medida deja la casilla tal como estaba. Si quieres marcar el ejercicio y guardar una marca, puedes pedir ambas cosas en la misma frase.

- «Ayer llegué a 100 BPM en escalas. Hoy he llegado a 112 en escalas y a 94 en improvisación». Por defecto, la tarjeta compara con el último registro de ese ejercicio en los 28 días o las cuatro semanas anteriores.
- «¿Cómo han evolucionado mis BPM en escalas?». También puedes tocar la medida para ver el historial. Se muestran hasta 28 días o cuatro semanas según el reinicio del módulo. Los huecos son periodos sin registro.
- «Hoy he vuelto a practicar escalas a 106 BPM». Si guardas el máximo, siguen figurando los 112 de hoy. Para rectificar, di «Corrige el máximo de hoy en escalas. Eran 108 BPM» o marca **Corregir el máximo guardado** al editar el valor.
- «En Práctica de guitarra, añade al cover una propiedad de texto para anotar qué parte he trabajado». La nueva propiedad comparte el calendario del ejercicio.

**Si ya tienes una tarjeta con minutos**, prueba «En Práctica de guitarra quita los minutos y el objetivo total. Conserva los tres ejercicios como casillas. Convierte los dos contadores de BPM existentes en propiedades de sus respectivos ejercicios y guarda el máximo diario». Revisa el resultado y usa **Deshacer** si hace falta. Se conservan las mediciones cuando se reutilizan sus identificadores, tipo y unidad. Los registros de minutos quedan fuera de las nuevas casillas.

**Para hacerlo a mano**, [guarda el módulo vacío](images/properties-create.png). Pulsa **Añadir el primer elemento** y crea una casilla por ejercicio. Pulsa **+**, selecciona **Propiedad de → Escalas**, escribe un título y elige **Medida**, la unidad **BPM** y **Valor a guardar → Máximo**. También puedes abrir la tarjeta por su título y elegir **Todos los elementos → Añadir propiedad**. Para otros usos puedes guardar el último valor, una elección, una nota o una casilla. El campo pertenece a un único elemento con nombre inequívoco.

Cada propiedad ocupa uno de los 64 espacios de la definición. Un módulo conectado que tome todos los ejercicios recibe una fila por ejercicio. Si quieres que se active una tarea al alcanzar 120 BPM en escalas, selecciona esa medida en **Elemento de origen** y escribe 120 en **Valor mínimo**.

## Elegir qué guardar y cómo comparar

Puedes cambiar cada medida por separado. Toca el título del módulo para abrirlo entero y pulsa el lápiz junto a la medida. En **Valor a guardar** elige el último valor, el máximo, el mínimo o el acumulado. En **Comparación y aspecto** puedes ajustar el resto. También puedes hacerlo por voz.

- «En Escalas quita la comparación. En Improvisar compara en porcentaje con mi récord histórico y pon una gráfica».
- «Vuelve a comparar Escalas con el último registro. Pon una barra hasta 140 BPM y oculta el historial al registrar».

![La misma tarjeta con una barra para Escalas y una gráfica para Improvisar](images/measurement-guitar.png)

En este ejemplo, Escalas pasa de 100 a 112 BPM y muestra **+12**. Improvisar pasa de un récord anterior de 90 a 94 BPM y muestra **+4,4 %**. Ocultar el historial conserva las mediciones. Puedes volver a mostrarlo o preguntar por la evolución.

El último registro y la media reciente usan los 28 días o las cuatro semanas anteriores. El récord anterior abarca todos los periodos previos. Los huecos se omiten y los ceros cuentan. Si la referencia es cero, se omite el porcentaje.

### Las mismas opciones en otros módulos

![Una tarjeta de natación con tres tipos de medida](images/measurement-card.png)

- **Natación.** «Guarda mi tiempo mínimo en 50 m libres. Menos es mejor. Pon un indicador de meta en 35 segundos». En otro módulo puedes pedir «Muestra la tarea de aumentar la distancia cuando alcance la meta de 50 m libres». Al conectar con la medida, **Completados** espera a que el tiempo sea de 35 segundos o menos. **Con registro** acepta cualquier tiempo. La casilla del ejercicio sigue siendo independiente.
- **Lectura.** «En Novela acumula las páginas de la semana y pon una barra hasta 120». Si llevas 30 páginas y añades 15, el total será 45. Para rectificar, di «Corrige el total de Novela a 40 páginas» o marca **Corregir el total guardado**.

PowerWeek guarda un resultado por día o semana. Si cambias la forma de calcularlo, se parte del valor guardado. Los intentos individuales de ese periodo no se pueden reconstruir.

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
