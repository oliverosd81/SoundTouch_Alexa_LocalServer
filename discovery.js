var Bonjour = require('bonjour-service').Bonjour;
var SoundTouchAPI = require('./api');

var SoundTouchDiscovery = function() {
    this.devices = [];
    this.bonjour = new Bonjour();
    this.browser = null;
};

SoundTouchDiscovery.prototype.addDevice = function(device) {
    this.devices[device.name] = device;
};

SoundTouchDiscovery.prototype.deleteDevice = function(device) {
    delete this.devices[device.name];
};

SoundTouchDiscovery.prototype.getDevices = function () {
    return this.devices;
};

SoundTouchDiscovery.prototype.getDevice = function (deviceName) {
    for(var device in this.devices) {
        var d = this.devices[device].getDevice();
        if (d.name == deviceName) {
            return this.devices[device];
        }
    }
    return undefined;
};

SoundTouchDiscovery.prototype.getDeviceForMacAddress = function (macAddress) {
    for(var device in this.devices) {
        var d = this.devices[device].getDevice();
        if (d.mac_address == macAddress) {
            return this.devices[device];
        }
    }
    return undefined;
};

SoundTouchDiscovery.prototype.getDevicesArray = function () {
    var deviceArray = [];
    for(var device in this.devices) {
        var d = this.devices[device].getDevice();
        deviceArray.push(d);
    }
    return deviceArray;
};

SoundTouchDiscovery.prototype.createZone = function(members, handler) {
    var data = '';
    var item = {};

    for (var i in members) {
        var member = members[i];
        if (i == 0) {
            item.master = member;
            data += '<zone master="' + member + '" senderIPAddress="127.0.0.1">';
        } else if (i == 1) {
            item.slaves = [];
            item.slaves.push(member);
            data += '<member>' + member + '</member>';
        } else  {
            item.slaves.push(member);
            data += '<member>' + member + '</member>';
        }
    }
    data += '</zone>';

    var device = this.getDeviceForMacAddress(item.master);

    device._setForDevice("setZone", data, function(json) {
        handler(json, item);
    });
};

SoundTouchDiscovery.prototype.search = function(callbackUp, callbackDown) {
    console.log("Started Searching for SoundTouch devices...");
    var discovery = this;

    this.browser = this.bonjour.find({ type: 'soundtouch' }, function(service) {
        console.log('Found device:', service.name);
        
        // Construir objeto compatible con el formato original
        var deviceInfo = {
            name: service.name,
            ip: service.addresses ? service.addresses.find(addr => addr.includes('.')) : service.host,
            port: service.port,
            mac_address: service.txt ? service.txt.MAC : 'unknown'
        };

        console.log('Device IP:', deviceInfo.ip, 'MAC:', deviceInfo.mac_address);

        var deviceAPI = new SoundTouchAPI(deviceInfo);
        discovery.addDevice(deviceAPI);
        
        if (callbackUp != undefined) {
            callbackUp(deviceAPI);
        }
    });

    // bonjour-service no tiene evento 'serviceDown' directo
    // pero el browser sigue activo buscando nuevos dispositivos
};

SoundTouchDiscovery.prototype.stopSearching = function() {
    if (this.browser != undefined) {
        this.browser.stop();
    }
};

module.exports = new SoundTouchDiscovery();