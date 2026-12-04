# Lector Test

App web para iPhone (en horizontal): a la izquierda se ve la cámara entera y a la derecha la pregunta tipo test con su respuesta razonada.

## Cómo funciona
1. Cuando la imagen está quieta y ha cambiado, un modelo rápido (Claude Haiku) **lee** las preguntas de la foto, sin responderlas.
2. Si una pregunta **ya está respondida**, se enseña la respuesta guardada y no se vuelve a razonar.
3. Si es nueva, un modelo más listo (Claude Opus 5.5 con esfuerzo alto) la **razona** y elige la opción correcta.
4. Si la cámara no se mueve, no se hacen peticiones.

Botones: ⚙︎ ajustes · AUTO lectura automática · ⚪ leer ahora · ❚❚ congelar imagen.

## Publicarla en GitHub Pages
1. En github.com/new crea un repositorio llamado `lector-test` (**Public**).
2. Pulsa **uploading an existing file**, arrastra todos los archivos de esta carpeta (no la carpeta) y pulsa **Commit changes**.
3. Ve a **Settings → Pages**. En *Source* elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`, y pulsa **Save**.
4. Espera 1–2 minutos. La web quedará en `https://TU-USUARIO.github.io/lector-test/`.

## Instalarla en el iPhone
1. Abre esa dirección en **Safari**.
2. Pulsa **Compartir → Añadir a pantalla de inicio**.
3. Ábrela, pulsa **Iniciar cámara** y permite el acceso.
4. En ⚙︎ pega tu **API key de Anthropic**: console.anthropic.com → API Keys. Hace falta cargar algo de saldo; pon un límite de gasto.

La API key se guarda solo en tu móvil, no en GitHub.

## Coste orientativo
Cada lectura (Haiku con una foto) cuesta una fracción de céntimo. Cada pregunta nueva razonada (Sonnet) también. Las preguntas repetidas y la cámara quieta no gastan razonamiento.
