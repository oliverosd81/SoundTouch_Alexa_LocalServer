var Bonjour = require('bonjour-service').Bonjour;
var bonjour = new Bonjour();

console.log('Buscando dispositivos SoundTouch en la red...');
console.log('(Espera 10-15 segundos)\n');

// Buscar específicamente SoundTouch
bonjour.find({ type: 'soundtouch' }, function(service) {
    console.log('=== ENCONTRADO ===');
    console.log('Nombre:', service.name);
    console.log('Host:', service.host);
    console.log('Puerto:', service.port);
    console.log('IPs:', service.addresses);
    console.log('TXT:', service.txt);
    console.log('==================\n');
});

// También buscar todos los servicios HTTP por si acaso
bonjour.find({ type: 'http' }, function(service) {
    if (service.name.toLowerCase().includes('bose') || 
        service.name.toLowerCase().includes('soundtouch')) {
        console.log('=== HTTP Service ===');
        console.log('Nombre:', service.name);
        console.log('Host:', service.host);
        console.log('==================\n');
    }
});

// Mantener buscando por 30 segundos
setTimeout(function() {
    console.log('Búsqueda finalizada.');
    process.exit(0);
}, 30000);