# Sicherheit

Bitte melde Sicherheitslücken nicht als öffentliches Issue, sondern über *Security → Report a vulnerability* in diesem Repository.

## Wie Depotwatch geschützt ist

- Die Oberfläche läuft mit `contextIsolation`, `sandbox` und ohne Node-Zugriff. Sie kann nur eine feste Liste von Funktionen im Hauptprozess aufrufen, und nur von der eigenen `app://`-Adresse aus.
- Strenge Content-Security-Policy: keine fremden Skripte, kein `eval`, keine Inline-Skripte.
- Links aus Nachrichten werden nur als `http(s)` und nur im Standardbrowser geöffnet.
- Der Anthropic-API-Key wird mit `safeStorage` (Schlüsselbund des Betriebssystems) verschlüsselt und nie in Sicherungen geschrieben.
- Beim Import werden Gegenkonto, IBAN und Verwendungszweck verworfen.
