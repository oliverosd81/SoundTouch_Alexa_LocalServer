var xml2js = require('xml2js');

var parser = new xml2js.Parser({
    explicitArray: false,
    trim: true,
    normalize: true,
    normalizeTags: false
});

module.exports = {

    convert: function (xml) {
        var result = null;
        parser.parseString(xml, function (err, parsed) {
            if (err) {
                console.error('XML Parse Error:', err);
                result = {};
            } else {
                result = parsed;
            }
        });
        return result;
    },

    convertResponse: function(response, handler) {
        var output = "";

        response.on('data', function (chunk) {
            output += chunk;
        });

        response.on('end', function() {
            parser.parseString(output, function (err, parsed) {
                if (err) {
                    console.error('XML Parse Error:', err);
                    handler({});
                } else {
                    handler(parsed);
                }
            });
        });
    }
};