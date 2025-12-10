# SoundTouch Alexa Local Server

Servidor local que se ejecuta en tu red doméstica para controlar altavoces Bose SoundTouch mediante comandos de voz de Alexa, después de que Bose discontinuara el soporte cloud para estos dispositivos.

## 🎯 Descripción

Este proyecto es un fork actualizado del trabajo original de [Zach Rose](https://github.com/Zach-Rose-Bose/SoundTouch_Alexa_LocalServer). El Local Server actúa como el controlador directo del altavoz Bose, recibiendo comandos desde el Remote Server (Heroku/MongoDB) y ejecutándolos a través de la API local del SoundTouch.

### Arquitectura del Sistema

```
┌─────────────┐     ┌─────────────┐     ┌─────────────────────┐     ┌──────────────┐     ┌─────────────┐
│   Alexa     │ ──▶ │   Lambda    │ ──▶ │   Remote Server     │ ──▶ │ Local Server │ ──▶ │    Bose     │
│  (Voz)      │     │   (AWS)     │     │ (Heroku + MongoDB)  │     │  (Windows)   │     │ SoundTouch  │
└─────────────┘     └─────────────┘     └─────────────────────┘     └──────────────┘     └─────────────┘
```

### Flujo de Comunicación

1. El usuario dice un comando a Alexa
2. La Lambda procesa el comando y lo envía al Remote Server (pushKey)
3. El Local Server (polling cada segundo) detecta comandos en el `keyStack`
4. El Local Server ejecuta el comando en el Bose vía API local (puerto 8090)
5. El Local Server elimina el comando procesado (shiftStack)
6. Cada 5 segundos, sincroniza el estado del Bose con el Remote Server

## 🔧 Cambios Realizados

### Actualización de Dependencias

El proyecto original tenía dependencias obsoletas e incompatibles con Windows. Se realizaron los siguientes cambios:

**package.json actualizado:**
```json
{
  "dependencies": {
    "bonjour-service": "^1.2.1",
    "express": "^4.18.2",
    "require-fu": "^1.0.2",
    "request": "^2.88.2",
    "xml2js": "^0.6.2"
  },
  "engines": {
    "node": "20.x"
  }
}
```

**Cambios principales:**
- `mdns` → `bonjour-service` (compatibilidad con Windows, sin dependencia de Bonjour SDK)
- `xml2json` → `xml2js` (mejor soporte y mantenimiento)
- Node.js 18 → Node.js 20

### Actualización de Discovery (mdns → bonjour-service)

**discovery.js - Cambios principales:**

```javascript
// ANTES (mdns - no funciona en Windows sin Bonjour SDK)
var mdns = require('mdns');
var browser = mdns.createBrowser(mdns.tcp('soundtouch'));

// DESPUÉS (bonjour-service - funciona en Windows nativamente)
var Bonjour = require('bonjour-service').Bonjour;
var bonjour = new Bonjour();

api.search = function() {
    console.log('Started Searching for SoundTouch devices...');
    var browser = bonjour.find({ type: 'soundtouch' }, function(service) {
        var deviceAPI = {};
        deviceAPI.name = service.name;
        
        // Obtener IP del servicio
        var ip = null;
        if (service.addresses && service.addresses.length > 0) {
            for (var i = 0; i < service.addresses.length; i++) {
                var addr = service.addresses[i];
                if (addr && addr.indexOf('.') !== -1 && !addr.startsWith('169.254')) {
                    ip = addr;
                    break;
                }
            }
        }
        
        if (!ip) {
            ip = service.referer ? service.referer.address : null;
        }
        
        if (!ip) {
            console.log('Could not determine IP for device:', service.name);
            return;
        }
        
        deviceAPI.ip = ip;
        deviceAPI.port = service.port || 8090;
        deviceAPI.mac_address = service.txt ? service.txt.mac : 'unknown';
        deviceAPI.url = 'http://' + ip + ':' + deviceAPI.port;
        deviceAPI.ws_url = 'ws://' + ip + ':8080';
        
        devices[deviceAPI.name.toLowerCase()] = deviceAPI;
        console.log('Found device:', deviceAPI.name);
        console.log('Device IP:', ip, 'MAC:', deviceAPI.mac_address);
    });
};
```

### Actualización de XML Parser (xml2json → xml2js)

Se actualizaron todos los archivos que usaban `xml2json` para usar `xml2js`:

**Patrón de migración:**

```javascript
// ANTES (xml2json)
var parser = require('xml2json');
var result = parser.toJson(data, { object: true });

// DESPUÉS (xml2js)
var xml2js = require('xml2js');
var parser = new xml2js.Parser({ explicitArray: false, mergeAttrs: true });
parser.parseString(data, function(err, result) {
    if (err) {
        console.log('XML Parse Error:', err);
        return;
    }
    // Usar result
});
```

**Archivos modificados:**
- `package/keys.js`
- `package/nowplaying.js`
- `package/presets.js`
- `package/select.js`
- `package/sources.js`
- `package/volume.js`
- `package/zone.js`

### Actualización de handleKeys y updateHomeState

Las funciones de sincronización con el Remote Server se actualizaron para usar `findOne` con filtro por `alexaID`:

**server.js - handleKeys:**

```javascript
function handleKeys() {
    request({
        'uri': bridgeBasePath + "/api/homes/findOne?filter=" + encodeURIComponent(JSON.stringify({where: {alexaID: bridgeID}})),
        'method': 'GET',
        'json': true
    }, function (error, response, body) {
        if (error) {
            console.log("Error:", error)
        } else {
            var keyStack = body.keyStack;
            if(!keyStack) {
                console.log("That home does not exist.")
            } else if(keyStack.length > 0) {
                // Ejecutar comando en el Bose
                request({
                    'uri': stServerBasePath + keyStack[0],
                    'method': 'GET',
                    'json': true
                }, function (error, response, body) {
                    if (error) {
                        console.log("Error:", error)
                    } else {
                        // Eliminar comando procesado
                        request({
                            'uri': bridgeBasePath + '/api/homes/shiftStack?bridgeID=' + bridgeID,
                            'method': 'GET',
                            'json': true
                        }, function (error, response, body) {
                            if (error) {
                                console.log("Error:", error)
                            } else {
                                console.log("server shifted.");
                            }
                        });
                    }
                });
            }
        }
    });
}
```

**server.js - updateHomeState:**

```javascript
function updateHomeState() {
    getBoseHomeState(function(homeStateGenerated) {
        console.log("Zones Playing:", homeStateGenerated.zonesPlaying);
        
        // Primero buscar el home por alexaID
        request({
            'uri': bridgeBasePath + "/api/homes/findOne?filter=" + encodeURIComponent(JSON.stringify({where: {alexaID: bridgeID}})),
            'method': 'GET',
            'json': true
        }, function (error, response, body) {
            if (error || !body || !body.id) {
                console.log("Home not found, cannot update");
                return;
            }
            
            // Actualizar usando el id de MongoDB
            var postOptions = {
                'uri': bridgeBasePath + "/api/homes/" + body.id,
                'method': 'PUT',
                'body': {
                    'currentState': homeStateGenerated,
                    'alexaID': bridgeID,
                    'keyStack': body.keyStack || []
                },
                'json': true
            };
            request(postOptions, function (error, response, body) {
                if (error) {
                    console.log("Error:", error)
                } else {
                    console.log(body);
                    console.log("Updater has run. Synced: " + new Date().toLocaleString());
                }
            });
        });
    });
}
```

## 🚀 Instalación y Configuración

### Prerrequisitos

- Node.js 20.x
- Windows 10/11 (también funciona en Linux/macOS)
- Altavoz Bose SoundTouch en la misma red
- Remote Server desplegado en Heroku
- Alexa Skill configurada

### Instalación

```bash
# Clonar el repositorio
git clone https://github.com/oliverosd81/SoundTouch_Alexa_LocalServer.git
cd SoundTouch_Alexa_LocalServer

# Instalar dependencias
npm install
```

### Configuración

Editar `server.js` con tus valores:

```javascript
// URL del Remote Server en Heroku
var bridgeBasePath = 'https://tu-app.herokuapp.com';

// Tu Alexa ID (se obtiene de los logs de la Lambda)
var bridgeID = "amzn1.ask.account.XXXX...";
```

### Ejecución

```bash
node server.js
```

**Salida esperada:**
```
No settings file found, will only use default settings
Registered:  /device/list
Registered:  /:deviceName/key/:key
...
Started Searching for SoundTouch devices...
HTTP REST server listening on port 5006
Found device: Bose
Device IP: 192.168.1.XXX MAC: XXXXXXXXXXXX
Zones Playing: [ 'bose' ]
Updater has run. Synced: ...
```

## 📡 API Local (Puerto 5006)

El servidor expone endpoints para control directo del Bose:

| Endpoint | Descripción |
|----------|-------------|
| `/device/list` | Lista dispositivos encontrados |
| `/device/listAdvanced` | Lista con información detallada |
| `/:deviceName/key/:key` | Envía comando (play, pause, etc.) |
| `/:deviceName/volume` | Obtiene volumen actual |
| `/:deviceName/volume/:volume` | Establece volumen |
| `/:deviceName/nowPlaying` | Información de reproducción actual |
| `/:deviceName/presets` | Lista de presets |
| `/:deviceName/sources` | Fuentes disponibles |

### Comandos Disponibles (Keys)

```
PLAY, PAUSE, PLAY_PAUSE, STOP
PREV_TRACK, NEXT_TRACK
VOLUME_UP, VOLUME_DOWN, MUTE
PRESET_1 - PRESET_6
POWER, THUMBS_UP, THUMBS_DOWN
SHUFFLE_ON, SHUFFLE_OFF
REPEAT_OFF, REPEAT_ONE, REPEAT_ALL
```

### Ejemplos de Uso

```bash
# Pausar reproducción
curl http://localhost:5006/Bose/key/pause

# Reproducir
curl http://localhost:5006/Bose/key/play

# Subir volumen
curl http://localhost:5006/Bose/key/VOLUME_UP

# Ver estado actual
curl http://localhost:5006/Bose/nowPlaying
```

## 📂 Estructura del Proyecto

```
SoundTouch_Alexa_LocalServer/
├── server.js           # Servidor principal y sincronización
├── discovery.js        # Descubrimiento mDNS de dispositivos Bose
├── package.json        # Dependencias
├── package/
│   ├── keys.js         # Comandos de control
│   ├── nowplaying.js   # Estado de reproducción
│   ├── presets.js      # Gestión de presets
│   ├── select.js       # Selección de fuentes
│   ├── sources.js      # Fuentes disponibles
│   ├── volume.js       # Control de volumen
│   └── zone.js         # Gestión de zonas multi-room
└── static/             # Archivos estáticos (TTS cache)
```

## 🔗 Proyectos Relacionados

- [SoundTouch Alexa Remote Server](https://github.com/oliverosd81/SoundTouch_Alexa_RemoteServer) - Servidor bridge en Heroku
- [Alexa Skill + Lambda](https://github.com/Zach-Rose-Bose/SoundTouch_Alexa_Skill) - Skill de Alexa

## ⚡ Comandos de Voz Soportados

Una vez configurado todo el sistema:

- "Alexa, pide a bose sound que **reproduzca**"
- "Alexa, pide a bose sound que **pause**"
- "Alexa, pide a bose sound que **suba el volumen**"
- "Alexa, pide a bose sound que **baje el volumen**"
- "Alexa, pide a bose sound que **pase a la siguiente**"
- "Alexa, pide a bose sound que **vuelva a la anterior**"

## 🙏 Agradecimientos

Este proyecto es un fork del trabajo original de **[Zach Rose](https://github.com/Zach-Rose-Bose)**:
- [SoundTouch_Alexa_LocalServer](https://github.com/Zach-Rose-Bose/SoundTouch_Alexa_LocalServer)

Gracias a Zach por crear la base de este proyecto que permite seguir usando los altavoces Bose SoundTouch con Alexa después de que Bose descontinuara el soporte cloud oficial en 2022.

## 📄 Licencia

Este proyecto se distribuye bajo la misma licencia que el proyecto original.

---

**Nota:** Este proyecto fue actualizado en diciembre de 2025 para funcionar con Node.js 20, Windows 11, y las versiones actuales de las dependencias.
