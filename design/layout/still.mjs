// Stills of moving artboards: runs each one's own script with a set clock. node still.mjs root Name:out:seconds[:px:py] ...
import fs from 'node:fs'; const [, , root, ...jobs] = process.argv;
for (const job of jobs) { const [name, out, sec, px, py] = job.split(':'); const src = fs.readFileSync(`${root}/project/${name}.dc.html`, 'utf8'), code = src.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  let now = 0, tick; class L { setState(n) { Object.assign(this.state, n) } }
  const c = new (new Function('DCLogic', 'matchMedia', 'performance', 'setInterval', 'clearInterval', code + ';return Component')(L, () => ({ matches: false }), { now: () => now }, f => (tick = f, 1), () => {}))(); c.componentDidMount();
  for (; now <= sec * 1000; now += 50) { if (px) c.renderVals().follow({ clientX: px * 1280, clientY: py * 720, currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) } }); tick() }
  const v = c.renderVals(); fs.writeFileSync(`${root}/project/${out}.dc.html`, src.replace(/<script type="text\/x-dc"[\s\S]*?<\/script>/, '').replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in v)) throw new Error('no ' + k); return typeof v[k] === 'function' ? '' : String(v[k]).replace(/&/g, '&amp;').replace(/</g, '&lt;') })) }
