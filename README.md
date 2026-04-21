# MemOS - Simulador de Administracion de Memoria

Aplicacion web educativa para simular administracion de memoria con particiones, estrategias de asignacion, liberacion de procesos, compactacion y trazabilidad visual del estado de memoria.

## Objetivo del proyecto

Este proyecto permite comprender, de forma visual e interactiva, como se comportan:

- Las estrategias de asignacion de memoria (`Worst Fit`, `Best Fit`, `First Fit`).
- La fragmentacion externa por operaciones `execute` y `kill`.
- La diferencia entre:
  - Compactacion total (`compact`), que reubica procesos.
  - Compactacion contigua local al liberar (`kill` con opcion activa), que solo fusiona huecos adyacentes inmediatos.

## Tecnologias

- HTML5
- CSS3
- JavaScript (vanilla)
- html2canvas (exportacion a PNG)

## Estructura del proyecto

- `index.html`: interfaz principal y secciones de configuracion/visualizacion.
- `css/style.css`: estilos globales, layout responsive, consola y componentes UI.
- `js/script.js`: logica de simulacion, parser de comandos, render, historial y exportacion.

## Funcionalidades principales

- Configuracion dinamica de particiones de memoria.
- Seleccion de estrategia de colocacion:
  - Peor ajuste (`worst`)
  - Mejor ajuste (`best`)
  - Primer ajuste (`first`)
- Ejecucion de comandos desde consola tipo editor.
- Ejecucion de comandos en lote (multilinea o separados por `;`).
- Boton `Pegar y ejecutar` desde portapapeles.
- Historial de comandos con opcion de copia.
- Ejemplos predefinidos para demostracion rapida.
- Exportacion del ejercicio a imagen PNG.
- Confirmacion de guardado antes de perder datos (reinicio/recarga).
- Panel de consola desplegable desde sidebar.

## Reglas de simulacion relevantes

### `execute <proceso> <tamano>K`

- Asigna memoria al proceso segun la estrategia activa.
- Si el bloque libre elegido es mayor al tamano solicitado, se divide en:
  - Bloque ocupado
  - Bloque libre remanente

### `kill <proceso>`

- Libera el/los bloques del proceso.
- Si la compactacion contigua esta desactivada:
  - Se respetan limites de particion original.
- Si la compactacion contigua esta activada:
  - Fusiona solo huecos libres contiguos inmediatos alrededor del proceso liberado.
  - Evita fusiones en cascada con huecos lejanos.

### `compact`

- Compactacion total:
  - Reubica procesos al inicio.
  - Unifica todo el espacio libre en un solo bloque final.

## Sintaxis de comandos soportada

- `execute p1 12K`
- `kill p1`
- `compact`

Tambien se admite lista de comandos:

```text
execute p1 12K
execute p2 30K
kill p1
compact
```

## Ejecucion local

No requiere build ni dependencias de Node.

1. Abrir `index.html` en el navegador.
2. Configurar particiones y estrategia.
3. Ejecutar comandos desde la consola o usar ejemplos predefinidos.

Sugerencia: usar un servidor local simple para evitar restricciones del navegador con algunas APIs.

## Flujo recomendado de uso

1. Definir particiones.
2. Aplicar configuracion.
3. Seleccionar estrategia.
4. Ejecutar comandos manuales o en lote.
5. Analizar historial y visualizacion de estados.
6. Exportar PNG del ejercicio.

## Alcance

Proyecto orientado a aprendizaje y demostracion academica de conceptos de administracion de memoria. No implementa politicas de SO reales a nivel kernel ni concurrencia.

## Mejoras futuras sugeridas

- Guardado/carga de escenarios en JSON.
- Modo paso a paso con reproduccion de comandos.
- Suite de pruebas unitarias para parser y algoritmos de asignacion.
- Internacionalizacion de textos de interfaz.
