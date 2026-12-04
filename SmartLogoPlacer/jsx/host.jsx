function decodeBase64(input) {
    var keyStr = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
    var output = "";
    var chr1, chr2, chr3, enc1, enc2, enc3, enc4;
    var i = 0;
    input = input.replace(/[^A-Za-z0-9\+\/\=]/g, "");
    while (i < input.length) {
        enc1 = keyStr.indexOf(input.charAt(i++));
        enc2 = keyStr.indexOf(input.charAt(i++));
        enc3 = keyStr.indexOf(input.charAt(i++));
        enc4 = keyStr.indexOf(input.charAt(i++));
        chr1 = (enc1 << 2) | (enc2 >> 4);
        chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
        chr3 = ((enc3 & 3) << 6) | enc4;
        output += String.fromCharCode(chr1);
        if (enc3 != 64) output += String.fromCharCode(chr2);
        if (enc4 != 64) output += String.fromCharCode(chr3);
    }
    return output;
}

function getActiveDocSize() {
    try {
        if (app.documents.length === 0) return "NO_DOC";
        var doc = app.activeDocument;
        var origRulerUnits = app.preferences.rulerUnits;
        app.preferences.rulerUnits = Units.PIXELS;
        var w = Math.round(doc.width.as("px"));
        var h = Math.round(doc.height.as("px"));
        app.preferences.rulerUnits = origRulerUnits;
        return w + "," + h;
    } catch (e) {
        return "NO_DOC";
    }
}

function placeFullOverlayPng(jsonStr) {
    try {
        if (app.documents.length === 0) return "NO_DOC";
        var data = eval("(" + jsonStr + ")");
        var doc = app.activeDocument;
        var origRulerUnits = app.preferences.rulerUnits;
        app.preferences.rulerUnits = Units.PIXELS;

        var pngFile = new File(data.filePath);
        if (!pngFile.exists) return "NO_FILE";

        var idPlc = charIDToTypeID("Plc ");
        var desc = new ActionDescriptor();
        desc.putPath(charIDToTypeID("null"), pngFile);
        desc.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
        executeAction(idPlc, desc, DialogModes.NO);

        var layer = doc.activeLayer;
        layer.name = data.name;
        if (data.opacity !== undefined) {
            layer.opacity = data.opacity;
        }

        app.preferences.rulerUnits = origRulerUnits;
        return "SUCCESS";
    } catch (e) {
        return e.toString();
    }
}

function placeSmartLogo(jsonStr) {
    try {
        if (app.documents.length === 0) return "NO_DOC";
        var data = eval("(" + jsonStr + ")");
        var doc = app.activeDocument;
        var origRulerUnits = app.preferences.rulerUnits;
        app.preferences.rulerUnits = Units.PIXELS;

        var docW = doc.width.as("px");
        var docH = doc.height.as("px");

        var refScaleBase = Math.sqrt(4000 * 6000);
        var currentScaleBase = Math.sqrt(docW * docH);
        var ratio = currentScaleBase / refScaleBase;

        var targetMaxDim = data.refSize * ratio;
        var targetMargin = data.refMargin * ratio;

        var tempFile = new File(Folder.temp + "/ps_smart_logo_" + new Date().getTime() + ".png");
        tempFile.encoding = "BINARY";
        tempFile.open("w");
        tempFile.write(decodeBase64(data.base64));
        tempFile.close();

        var idPlc = charIDToTypeID("Plc ");
        var desc = new ActionDescriptor();
        desc.putPath(charIDToTypeID("null"), tempFile);
        desc.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
        executeAction(idPlc, desc, DialogModes.NO);

        var logoLayer = doc.activeLayer;
        logoLayer.name = "Logo - " + data.name;

        var b = logoLayer.bounds;
        var curW = b[2].as("px") - b[0].as("px");
        var curH = b[3].as("px") - b[1].as("px");

        var scaleFactor = (curW >= curH) ? (targetMaxDim / curW) * 100 : (targetMaxDim / curH) * 100;
        logoLayer.resize(scaleFactor, scaleFactor, AnchorPosition.MIDDLECENTER);

        b = logoLayer.bounds;
        var left = b[0].as("px");
        var top = b[1].as("px");
        var right = b[2].as("px");
        var bottom = b[3].as("px");

        var deltaX = 0;
        var deltaY = 0;

        if (data.corner === "TL") {
            deltaX = targetMargin - left;
            deltaY = targetMargin - top;
        } else if (data.corner === "TR") {
            deltaX = (docW - targetMargin) - right;
            deltaY = targetMargin - top;
        } else if (data.corner === "BL") {
            deltaX = targetMargin - left;
            deltaY = (docH - targetMargin) - bottom;
        } else if (data.corner === "BR") {
            deltaX = (docW - targetMargin) - right;
            deltaY = (docH - targetMargin) - bottom;
        }

        logoLayer.translate(deltaX, deltaY);

        if (data.opacity !== undefined) {
            logoLayer.opacity = data.opacity;
        }

        tempFile.remove();
        app.preferences.rulerUnits = origRulerUnits;
        return "SUCCESS";
    } catch (e) {
        return e.toString();
    }
}