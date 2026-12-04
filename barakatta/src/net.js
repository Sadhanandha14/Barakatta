/*NET_START*/
// Online rooms over WebSocket. When the page is served by server.js (http/https), this provides the same
// "room" interface the game already uses (join, presence, peers, onPeers, leave), so no other code changes.
(function () {
  if (window.claude || !/^https?:$/.test(location.protocol)) return;
  const URL_WS = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws";
  function joinRoom(name) {
    return new Promise((resolve, reject) => {
      const st = { ws: null, peers: [], pres: {}, cbs: [], left: false, first: true, timer: null };
      const room = {
        presence(patch) { Object.assign(st.pres, patch); send({ t: "pres", patch }); return Promise.resolve(); },
        peers() { return st.peers; },
        onPeers(cb) { st.cbs.push(cb); },
        onConnection() {},
        leave() { st.left = true; clearTimeout(st.timer); try { st.ws && st.ws.close(); } catch (e) {} return Promise.resolve(); },
      };
      function send(o) { if (st.ws && st.ws.readyState === 1) st.ws.send(JSON.stringify(o)); }
      function connect() {
        let ws; try { ws = new WebSocket(URL_WS); } catch (e) { if (st.first) reject({ code: "connect" }); return; }
        st.ws = ws;
        const giveUp = st.first ? setTimeout(() => { if (st.first) { st.first = false; st.left = true; try { ws.close(); } catch (e) {} reject({ code: "timeout" }); } }, 8000) : 0;
        ws.onopen = () => send({ t: "join", room: name, presence: st.pres });
        ws.onmessage = ev => {
          let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
          if (m.t !== "peers") return;
          st.peers = m.peers;
          if (st.first) { st.first = false; clearTimeout(giveUp); resolve(room); }
          st.cbs.forEach(cb => { try { cb(); } catch (e) { console.error(e); } });
        };
        ws.onclose = () => {
          clearTimeout(giveUp);
          if (st.left) return;
          if (st.first) { st.first = false; reject({ code: "closed" }); return; }
          st.timer = setTimeout(connect, 1200);     // connection dropped: reconnect and rejoin with the same presence
        };
        ws.onerror = () => {};
      }
      connect();
    });
  }
  window.claude = { use: async kind => (kind === "room" ? { join: joinRoom } : null) };
})();
/*NET_END*/
