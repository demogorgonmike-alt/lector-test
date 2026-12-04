# Lector Test

App web para iPhone (en horizontal): a la izquierda se ve la cámara entera y a la derecha la pregunta tipo test con su respuesta razonada.

## Cómo funciona
1. Cuando la imagen está quieta y ha cambiado, la app manda la foto a la IA.
2. **Gemini (gratis, por defecto):** en una sola llamada lee las preguntas y las resuelve. Devuelve la respuesta, la dificultad, el tiempo estimado y si necesita cálculos.
3. Si una pregunta **ya está respondida**, se enseña la respuesta guardada.
4. Si la cámara no se mueve, no se hacen peticiones. Con Gemini gratis hay como mucho una lectura cada 4 s, y si se acaba el cupo la app espera sola.
5. **Claude (opcional, de pago):** Haiku lee y Opus 5.5 con esfuerzo alto razona. Se elige en ⚙︎.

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
4. En ⚙︎ pega tu **API key de Gemini**: aistudio.google.com → **Get API key** → **Create API key**. Es gratis y no pide tarjeta.

La API key se guarda solo en tu móvil, no en GitHub.

## Coste
Con Gemini el coste es **0 €**, siempre que no vincules una cuenta de facturación al proyecto de Google. El nivel gratuito tiene límites por minuto y por día.
