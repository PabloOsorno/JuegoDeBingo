# Bingo Royale — Duelo Justo

Juego de Bingo web 100% estático (HTML + CSS + ES Modules), diseñado para publicarse gratis en **GitHub Pages** y jugarse en tiempo real contra tu pareja desde cualquier teléfono o computadora.

## Características
- **Juego 100% Justo (`CSPRNG` + `SHA-256`)**:
  - Las 75 bolas y los cartones se generan con `window.crypto.getRandomValues()` y Fisher-Yates sin sesgo.
  - Al iniciar cada ronda, se genera un hash `SHA-256` de compromiso sobre el orden secreto del bombo y se revela al terminar para verificar que nadie manipuló las bolas.
  - El botón **¡BINGO!** valida estrictamente que los números marcados realmente hayan salido.
- **Multijugador Online sin servidor propio (WebRTC / PeerJS)**:
  - Crea una sala y comparte el código (`BINGO-XXXX`) o el enlace directo de invitación (`?room=BINGO-XXXX`).
  - Ve en tiempo real cuándo tu pareja está "¡A 1 de Bingo!".
- **Modos de Victoria**: Línea (horizontal, vertical o diagonal), 4 Esquinas + Centro, Forma de X y Cartón Lleno.
- **Modo Mismo Dispositivo**: 2 cartones frente a frente en la misma pantalla o modo práctica para 1 jugador.
- **Diseño y Audio**: Tema oscuro/claro, bolas 3D animadas, tablero maestro 1–75, confeti y efectos de sonido sintetizados con Web Audio API.

## Cómo publicarlo en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo, `bingo`).
2. Sube todos los archivos de esta carpeta (`index.html`, `styles.css`, `README.md` y la carpeta `js/`) a la rama `main`:
   ```bash
   git init
   git add .
   git commit -m "Bingo Royale listo para jugar"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/bingo.git
   git push -u origin main
   ```
3. En tu repositorio de GitHub, ve a **Settings → Pages**.
4. En **Build and deployment → Source**, elige **Deploy from a branch**, selecciona la rama **`main`** y carpeta **`/ (root)`**, y guarda.
5. En unos segundos GitHub te dará tu enlace público, por ejemplo:
   `https://TU_USUARIO.github.io/bingo/`
6. Abre ese enlace, crea una sala, dale a **Copiar enlace** y mándaselo a tu novia por WhatsApp. ¡Listo para jugar!
