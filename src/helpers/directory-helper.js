const fs = require('fs');

function listDirectory(pathname) {
    return fs.promises.readdir(pathname);
}

// Resolves with the first created directory, or undefined when it existed.
function createDirectory(pathname) {
    return fs.promises.mkdir(pathname, { recursive: true });
}

module.exports = {
    listDirectory,
    createDirectory
};
