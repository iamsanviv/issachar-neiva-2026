# Issachar Neiva · Registro de personas nuevas

Landing para que el equipo registre a las personas nuevas del sábado y el domingo.
Cada registro se guarda al instante en la hoja **NUEVOS ISSACHAR NEIVA 2026**
(pestaña **Registros**) y aparece en tiempo real en todas las pantallas abiertas.

- Formulario: nombre completo, edad, teléfono (opcional) + ¿tiene WhatsApp? / número de WhatsApp,
  ¿vive en Neiva? / ciudad, ¿quién lo invitó? o ¿cómo se enteró? (redes sociales, radio, en la calle, otro).
- La noche (Sábado / Domingo) se asigna sola según la fecha de Colombia del registro.
- Teléfonos y WhatsApp repetidos se bloquean y se muestra a nombre de quién está.
- Contador en vivo, nuevos por noche, de dónde vienen, cómo llegaron, ranking de quién invitó más y lista con búsqueda.
- Sin `DATA_URL` en `config.js`, funciona en **modo demo** (no guarda nada).

## Conectar con la hoja

1. Abre la hoja → **Extensiones → Apps Script**.
2. Pega `apps-script/Code.gs` y guarda.
3. Elige la función **`instalar`** → **▷ Ejecutar** → acepta permisos.
   Crea la pestaña **Registros**, pone la hoja en hora de Colombia y activa la detección de ediciones a mano.
4. **Implementar → Nueva implementación → Aplicación web** (Ejecutar como: Yo · Acceso: Cualquier persona).
5. Pega la URL `/exec` en `config.js` → `DATA_URL`.

Cambios futuros del script: **Administrar implementaciones → ✏️ → Nueva versión** (la URL no cambia).

## Límite

Cada pantalla abierta ocupa una ejecución de Apps Script mientras espera cambios
(Google permite unas 30 simultáneas por cuenta). Para un equipo de 3–4 personas sobra.
