/** Keeps time for a recording. A page that lies behind others gets its own clock slowed down; a worker does not. */
setInterval(() => self.postMessage(0), 1000 / 15);
