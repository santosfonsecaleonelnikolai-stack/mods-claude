# Mods para Claude Code

Tres mods para [Claude Code](https://claude.com/claude-code) que cambian cómo se ve y cómo suena:
una **campanita** que te avisa, una **línea de uso** con Clawd sobre el prompt y un **panel de agentes**.

Funcionan en la app de escritorio de Claude (pestaña Code) y en la terminal.

---

## 🔔 Campanita

- Suena una campanita cada vez que Claude **termina de responder**.
- Suena **dos toques** cuando Claude **te necesita**: te pide permiso, te hace una pregunta o te enseña su plan.
- No suena por los subagentes ni cuando interrumpes a Claude.

| Comando | Qué hace |
| --- | --- |
| `/campanita` | La apaga o la prende (se recuerda para las siguientes sesiones) |
| `/campanita probar` | La toca para oírla |

## 📊 Línea de uso

Una sola línea de colores sobre el prompt, con Clawd al inicio:

![La línea de uso](docs/linea-uso.svg)

- **5h** y **7d**: cuánto llevas usado de tus límites. Desde la mitad te dice cuándo se reinicia (`↻2h10`).
- **ctx**: qué tan lleno está el contexto de la conversación.
- El **gasto** de la sesión y cuánto le queda a la **caché** antes de enfriarse.
- Cada número se pone amarillo al 75 % y rojo al 90 %.

Clawd trabaja mientras Claude responde, se queda despierto un rato y luego se duerme:

![Clawd trabajando](docs/clawd-trabajando.svg) ![Clawd despierto](docs/clawd-despierto.svg) ![Clawd durmiendo](docs/clawd-durmiendo.svg)

## 🤖 Panel de agentes

Un panel al lado del chat con una tarjeta por cada subagente que Claude pone a trabajar:

![El panel de agentes](docs/panel-agentes.svg)

- Clawd con una ropita distinta según la tarea (detective para buscar, policía para revisar, pintor para diseñar…).
- El modelo, cuántas herramientas lleva, los tokens y su progreso con una barra de color.
- Un botón **Ver agentes** sobre el prompt, que aparece cuando hay agentes.
- **Limpiar terminados** para quitar las tarjetas que ya acabaron.
- Un aviso cuando terminan todos los agentes.

| Comando | Qué hace |
| --- | --- |
| `/agentes` | Abre el panel |

---

## Instalar

### En la terminal

Abre `claude` y escribe, uno por uno, los mods que quieras:

```
/plugin install campanita --marketplace santosfonsecaleonelnikolai-stack/mods-claude
```

```
/plugin install linea-uso --marketplace santosfonsecaleonelnikolai-stack/mods-claude
```

```
/plugin install panel-agentes --marketplace santosfonsecaleonelnikolai-stack/mods-claude
```

La primera vez te pregunta si quieres agregar el marketplace: responde `y`. Luego elige dónde instalarlo
(con Enter queda para tu usuario, en todas tus sesiones).

También se puede desde la consola, sin abrir Claude:

```
claude plugin install campanita --marketplace santosfonsecaleonelnikolai-stack/mods-claude
```

### En la app de escritorio

1. Haz clic en **+** junto a la caja donde escribes.
2. Entra a **Plugins** → **Add marketplace** y escribe `santosfonsecaleonelnikolai-stack/mods-claude`.
3. Elige el mod y dale a **Add plugin**.

Un mod instalado desde la terminal también aparece en la app de escritorio.

### Actualizar

```
claude plugin marketplace update mis-mods
```

Luego escribe `/reload-plugins` en Claude, o abre una sesión nueva.

### Quitar uno

```
claude plugin uninstall campanita@mis-mods
```

---

## Requisitos

- Claude Code reciente. Estos mods usan los *function hooks* de Claude Code, que todavía están en acceso
  anticipado y pueden cambiar. Probados con las versiones 2.1.317 y 2.1.345.
- La campanita suena en Windows, macOS y Linux.

## Para quien quiera tocar el código

Cada carpeta es un mod: `.claude-plugin/plugin.json`, `hooks/` con el código y `tests/` con sus pruebas.

```
claude plugin test ./campanita
claude plugin validate ./campanita
```

Las imágenes de este README salen de los mismos dibujos de los mods: `node docs/generar.mjs`
(Node 23.6 o más nuevo).

## Licencia

[MIT](LICENSE): puedes usarlos, copiarlos y cambiarlos.
