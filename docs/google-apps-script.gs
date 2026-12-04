/**
 * S.O.P. V6 — Puente Seguro de Sincronización con Google Sheets (Google Apps Script)
 *
 * INSTRUCCIONES DE INSTALACIÓN:
 * 1. Abre tu Google Sheet -> Extensiones -> Apps Script.
 * 2. Pega este código en `Code.gs`.
 * 3. Ve a Configuración del proyecto (icono de engranaje) -> Propiedades de la secuencia de comandos.
 * 4. Agrega una propiedad llamada `SOP_WEBHOOK_TOKEN` con una clave secreta larga (ej. 32+ caracteres aleatorios).
 * 5. Haz clic en Implementar -> Nueva implementación -> Aplicación web.
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona (la seguridad la valida el token secreto).
 * 6. Copia la URL de la Web App y tu `SOP_WEBHOOK_TOKEN` en S.O.P. V6 -> Herramientas -> Respaldo.
 */

function isAuthorized_(tokenRecibido) {
  var expected = PropertiesService.getScriptProperties().getProperty("SOP_WEBHOOK_TOKEN");
  if (!expected || expected.length < 12) {
    return false;
  }
  return typeof tokenRecibido === "string" && tokenRecibido === expected;
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut_({ ok: false, error: "Cuerpo vacío" });
    }

    var body = JSON.parse(e.postData.contents);
    if (!isAuthorized_(body.token)) {
      return jsonOut_({ ok: false, error: "Token inválido o SOP_WEBHOOK_TOKEN no configurado en Apps Script" });
    }

    var payload = body.snapshot;
    if (!payload || typeof payload !== "object") {
      return jsonOut_({ ok: false, error: "Snapshot ausente o inválido" });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // 1. Clúster de Habilidad
    var shCluster = ss.getSheetByName("Cluster_Habilidad") || ss.insertSheet("Cluster_Habilidad");
    shCluster.clearContents();
    shCluster.appendRow([
      "Fecha",
      "Tema del Día",
      "Logro del Día",
      "Píldoras Info",
      "Podcast",
      "Audiolibro",
      "Libro",
      "Cursos",
      "Documental",
      "Teoría",
      "Completado (9)"
    ]);
    var clusters = payload.dailyClusters || {};
    var clusterKeys = ["tema", "logro", "pildoras", "podcast", "audiolibro", "libro", "cursos", "documental", "teoria"];
    Object.keys(clusters).sort().forEach(function (fecha) {
      var c = clusters[fecha] || {};
      var llenos = clusterKeys.filter(function (k) {
        return typeof c[k] === "string" && c[k].trim() !== "";
      }).length;
      shCluster.appendRow([
        fecha,
        c.tema || "",
        c.logro || "",
        c.pildoras || "",
        c.podcast || "",
        c.audiolibro || "",
        c.libro || "",
        c.cursos || "",
        c.documental || "",
        c.teoria || "",
        llenos + "/9"
      ]);
    });

    // 2. Matriz de Cumplimiento
    var shMarks = ss.getSheetByName("Matriz_Cumplimiento") || ss.insertSheet("Matriz_Cumplimiento");
    shMarks.clearContents();
    shMarks.appendRow(["Fecha", "Objetivo_ID", "Nombre_Objetivo", "Tipo", "Estado"]);
    var objs = payload.dailyObjectives || [];
    var marks = payload.dailyObjectiveMarks || {};
    Object.keys(marks).sort().forEach(function (fecha) {
      var mDia = marks[fecha] || {};
      Object.keys(mDia).forEach(function (objId) {
        if (mDia[objId]) {
          var found = objs.filter(function (o) { return o.id === objId; })[0];
          shMarks.appendRow([
            fecha,
            objId,
            found ? found.nombre : objId,
            found ? found.tipo : "Objetivo",
            "X"
          ]);
        }
      });
    });

    // 3. Respaldo JSON
    var shRaw = ss.getSheetByName("Respaldo_JSON") || ss.insertSheet("Respaldo_JSON");
    shRaw.clearContents();
    shRaw.getRange(1, 1).setValue("Última Sincronización: " + new Date().toISOString());
    shRaw.getRange(2, 1).setValue(JSON.stringify(payload));

    return jsonOut_({ ok: true, syncedAt: new Date().toISOString() });
  } catch (err) {
    return jsonOut_({ ok: false, error: err.toString() });
  }
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
