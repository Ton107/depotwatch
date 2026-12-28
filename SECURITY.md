# Sicherheit

Bitte melde Sicherheitslücken nicht als öffentliches Issue, sondern über *Security → Report a vulnerability* in diesem Repository.

## Wie Depotwatch geschützt ist

- Die Oberfläche läuft mit `contextIsolation`, `sandbox` und ohne Node-Zugriff. Sie kann nur eine feste Liste von Funktionen im Hauptprozess aufrufen, und nur von der eigenen `app://`-Adresse aus.
- Strenge Content-Security-Policy: keine fremden Skripte, kein `eval`, keine Inline-Skripte.
- Links aus Nachrichten werden nur als `http(s)` und nur im Standardbrowser geöffnet.
- Die Keys für Claude, EODHD und andere Anbieter werden mit `safeStorage` (Schlüsselbund des Betriebssystems) verschlüsselt. Sie stehen in keiner Sicherung, keiner Fehlermeldung und keiner Diagnose und gehen nur an den jeweiligen Anbieter. Links auf weitere Seiten einer Antwort werden nur verfolgt, wenn sie zu eodhd.com führen.
- Texte aus Nachrichten und Pflichtmeldungen gehen als gekennzeichnete Quellen an Claude. Claude hat dabei keine Werkzeuge und kann nichts auslösen, nur Text zurückgeben.
- Beim Import werden Gegenkonto, IBAN und Verwendungszweck verworfen.
