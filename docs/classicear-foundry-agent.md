# ClassicEar Research Agent

Stand: 28. Dezember 2026

Der Agent `classicear-research-metadata` reichert Spotify-Metadaten für das Klassikquiz mit Informationen über das ursprüngliche Werk an. Er verwendet deutschsprachige musikwissenschaftliche Anweisungen, Websuche und eine strukturierte JSON-Ausgabe.

## Foundry-Konfiguration

- **Projekt:** `classicear`
- **Endpunkt:** `https://classicear-resource.services.ai.azure.com/api/projects/classicear`
- **Agent:** `classicear-research-metadata`, Version 1
- **Modellbereitstellung:** `model-router`
- **Werkzeug:** Websuche
- **Protokoll:** Responses

Die Agentendefinition ist aktiv. Der Funktionstest im Zielprojekt war zuletzt noch nicht erfolgreich: Azure meldete, dass das Instant-Inference-Kontingent initialisiert wird. Nach einigen Minuten erneut testen. Die ursprüngliche Agentenversion im Projekt `production` besteht weiterhin.

## Authentifizierung

Der Zugriff erfolgt über Microsoft Entra ID mit `DefaultAzureCredential`. Für die lokale Entwicklung kann die Anmeldung über die Azure CLI erfolgen:

```powershell
az login
```

Das angemeldete Konto benötigt Zugriff auf das Foundry-Projekt und Berechtigungen zum Aufrufen des Agenten und der Modellbereitstellung. Für den Betrieb in Azure eignet sich eine verwaltete Identität mit passenden Projektberechtigungen. Keine Zugangsdaten oder Tokens im Browser, Quellcode oder Repository speichern.

Für Python werden `azure-identity` und `azure-ai-projects` benötigt. Die verwendete SDK-Version muss `AIProjectClient`, `get_openai_client` und die Agenten-API unterstützen; je nach Version kann ein Preview-Paket erforderlich sein.

## Beispielaufruf

```python
import json
from azure.identity import DefaultAzureCredential
from azure.ai.projects import AIProjectClient

endpoint = "https://classicear-resource.services.ai.azure.com/api/projects/classicear"
agent_name = "classicear-research-metadata"
track = {
    "id": "spotify:7tA06vpF3Im6oBQgrgJbv3",
    "url": "https://open.spotify.com/track/7tA06vpF3Im6oBQgrgJbv3",
    "title": "Le nozze di Figaro, K. 492, Act I: No. 10, Non più andrai",
    "artists": ["Wolfgang Amadeus Mozart", "Bryn Terfel"],
    "album": "Mozart Collection",
    "releaseYear": 2005,
    "isrc": "DEF059404530",
}

with DefaultAzureCredential() as credential, AIProjectClient(
    endpoint=endpoint, credential=credential, allow_preview=True
) as project:
    client = project.get_openai_client(agent_name=agent_name)
    conversation = client.conversations.create()
    response = client.responses.create(
        conversation=conversation.id,
        input=[{"role": "user", "content": json.dumps(track, ensure_ascii=False)}],
    )
    result = {track["id"]: json.loads(response.output_text)}
    print(json.dumps(result, indent=2, ensure_ascii=False))
```

## Ein- und Ausgabe

Die Eingabe ist ein JSON-Objekt mit Spotify-ID, Titel, Beteiligten, Album, Veröffentlichungsjahr und ISRC; eine Spotify-URL kann ergänzt werden. Der Agent behandelt diese Werte als Daten. Die aufrufende Anwendung ergänzt die Spotify-ID als Schlüssel um das Ergebnis.

Die strukturierte Ausgabe enthält ausschließlich folgende Pflichtfelder:

| Feld | Bedeutung |
| --- | --- |
| `piece` | Originaltitel des Werks einschließlich Werkverzeichnisnummer und gegebenenfalls Ausschnitt |
| `composer` | Ursprünglicher Komponist |
| `era` | Musikgeschichtliche Hauptepoche |
| `subEra` | Passende Unterepoche oder Stilströmung |
| `pieceType` | Musikalische Form oder Gattung auf Deutsch |
| `year` | Jahr der Fertigstellung der Komposition |
| `themes` | Bis zu fünf inhaltliche Themen |
| `historicalFact` | Historisch belegter Fakt zum Werk |
| `funFact` | Ein anderer, unterhaltsamer Fakt zum Werk |

Unbekannte Einzelwerte sind `null`; `themes` ist eine Liste. `era` und `subEra` sind auf die im Agentenschema definierten Werte beschränkt. Zusätzliche Felder sind nicht erlaubt. Das Erscheinungsjahr der Aufnahme darf nicht als Kompositionsjahr verwendet werden.

Die strukturierte Ausgabe gewährleistet das JSON-Format, nicht die sachliche Richtigkeit oder jede inhaltliche Vorgabe. Ergebnisse sollten fachlich geprüft werden. Das Schema enthält keine Quellenfelder.

## Fehlersuche

Bei Authentifizierungsfehlern Anmeldung, Mandant und Projektberechtigungen prüfen. Bei `deployment_disabled` aufgrund der Initialisierung einige Minuten warten und erneut testen; bei anhaltenden Fehlern Modellbereitstellung und Kontingent im Zielprojekt prüfen. Websuche und Modellnutzung können Kosten verursachen.
