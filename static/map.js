// Hand-drawn, approximate coastlines for a schematic display. Coordinates are
// longitude/latitude pairs. No geolocation, tile server or visitor IP is used.
const land=[
  '-168 66 -165 70 -155 72 -139 69 -134 70 -128 68 -122 70 -114 68 -100 70 -96 67 -92 69 -88 67 -96 60 -93 56 -82 52 -79 56 -78 61 -74 63 -68 59 -63 60 -57 53 -62 50 -69 48 -63 48 -61 45 -70 43 -74 40 -75 36 -80 32 -80 26 -82 25 -85 30 -89 29 -94 30 -97 26 -96 21 -90 19 -87 22 -86 19 -89 16 -84 16 -82 10 -78 9 -77 7 -81 8 -84 9 -86 13 -91 14 -97 16 -105 20 -106 24 -111 28 -114 32 -109 23 -112 24 -117 32 -121 36 -125 42 -124 48 -128 51 -131 55 -137 58 -145 61 -151 60 -160 56 -166 55 -158 59 -163 58 -166 62 -161 64',
  '-80 9 -74 12 -70 11 -66 10 -62 10 -60 8 -56 6 -50 3 -49 0 -44 -2 -39 -3 -35 -6 -37 -12 -39 -14 -40 -20 -44 -23 -48 -25 -49 -29 -53 -34 -57 -35 -57 -38 -62 -40 -64 -43 -66 -47 -68 -51 -65 -55 -71 -54 -75 -50 -76 -45 -74 -38 -72 -33 -71 -26 -70 -19 -75 -15 -78 -9 -81 -5 -80 0 -77 4',
  '-73 77 -62 81 -40 83 -18 80 -22 74 -20 69 -26 67 -37 65 -43 60 -48 60 -54 67 -52 72 -61 76',
  '-90 73 -83 74 -78 71 -73 72 -62 66 -65 63 -71 64 -72 68 -80 67 -84 71',
  '-117 72 -109 76 -101 74 -103 71 -112 71','-99 76 -90 80 -75 81 -78 76 -88 75',
  '-25 66 -17 67 -13 65 -19 63 -24 64','-85 23 -78 22 -74 20 -80 20',
  '-17 15 -16 22 -12 26 -10 31 -6 36 4 37 11 37 11 34 16 31 21 33 26 31 33 31 36 26 40 17 44 12 51 12 49 7 43 0 39 -5 40 -13 35 -18 35 -23 30 -31 25 -34 18 -35 15 -29 12 -20 13 -13 11 -6 8 -2 10 4 5 5 1 6 -7 4 -11 6 -14 10',
  '43 -24 44 -17 49 -12 50 -17 46 -25',
  '-10 36 -9 43 -2 44 -5 48 1 50 5 53 8 54 10 57 13 55 17 55 22 59 28 60 25 62 20 65 17 60 15 56 11 58 7 58 5 62 11 65 15 69 25 71 33 70 41 67 36 65 45 67 45 69 54 68 61 69 66 71 70 72 69 67 73 66 75 72 87 74 97 77 105 75 113 73 122 73 130 70 139 72 149 71 160 69 170 69 179 66 176 62 170 64 163 60 161 55 156 51 155 57 160 61 151 59 143 59 137 55 141 51 136 45 131 42 128 41 129 36 126 35 124 40 121 39 121 36 118 34 122 31 120 26 117 23 110 21 108 22 106 19 109 15 108 11 105 9 103 12 101 13 100 8 104 2 101 3 98 8 98 15 95 16 92 21 88 22 86 20 81 16 80 10 77 8 74 15 72 20 69 22 67 25 61 25 57 26 51 28 48 30 51 25 56 26 59 22 55 17 47 14 43 13 40 20 36 26 34 31 36 36 31 36 27 38 29 42 35 42 40 41 39 44 34 46 29 45 25 40 23 37 20 39 17 44 13 45 16 41 18 40 16 38 12 42 9 44 4 43 0 39 -5 36',
  '-8 50 -5 53 -6 58 -3 59 0 55 2 52 -2 50','-10 51 -10 55 -6 55 -6 52',
  '130 31 132 34 138 36 141 41 142 37 139 34 135 33','140 42 142 46 146 44 144 42',
  '79 9 82 7 81 5 79 6','95 6 100 3 106 -5 104 -6 99 -2',
  '108 1 116 7 119 4 116 -4 111 -3','106 -6 114 -7 116 -9 109 -8',
  '120 18 123 17 124 12 127 7 124 5 122 10','120 -1 125 2 123 -5 119 -4',
  '131 -2 138 -2 144 -4 151 -9 147 -10 142 -8 136 -6',
  '113 -22 117 -20 122 -18 126 -14 130 -15 131 -12 136 -12 137 -16 141 -17 143 -11 146 -18 150 -22 153 -27 151 -34 147 -38 141 -38 136 -35 133 -32 127 -32 123 -34 116 -35 114 -28',
  '144 -40 149 -41 147 -44 145 -43','166 -46 172 -41 174 -42 170 -46','174 -41 174 -35 178 -38'
]
const cities={Seattle:[-122,47],London:[-1,51],Tokyo:[139,36],'São Paulo':[-46,-23],
 Lagos:[3,6],Singapore:[104,1],Sydney:[151,-34],Frankfurt:[9,50],
 Toronto:[-79,44],'Cape Town':[18,-34],Seoul:[127,37],Mumbai:[73,19]}
const colors={Blocked:'#ff756a',Suspicious:'#ffbc59',Failed:'#ffbc59',Allowed:'#baf76a'}
const rank=['Allowed','Failed','Suspicious','Blocked']
const mask=document.createElement('canvas')
mask.width=1440
mask.height=600
const ink=mask.getContext('2d')
for(const poly of land){
  const p=poly.split(' ').map(Number)
  ink.beginPath()
  for(let j=0;j<p.length;j+=2) ink.lineTo((p[j]+180)*4,(87-p[j+1])*4)
  ink.closePath()
  ink.fill()
}
const pixels=ink.getImageData(0,0,1440,600).data
export function mountMap(root,events){
  const canvas=root.querySelector('canvas')
  const tip=root.querySelector('.map-tip')
  const ctx=canvas.getContext('2d')
  let scale=1, dx=0,dy=0,drag,markers=[],focus
  const points={}
  for(const event of events){
    const point=points[event.city]??={count:0,status:'Allowed'}
    point.count++
    if(rank.indexOf(event.status)>rank.indexOf(point.status)) point.status=event.status
  }
  const draw=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(3,window.devicePixelRatio||1)
    if(!w||!h)return
    canvas.width=w*dpr
    canvas.height=h*dpr
    ctx.scale(dpr,dpr)
    const u=Math.min(w/350,h/141)*scale
    dx=Math.max(-w*(scale-1)/2,Math.min(w*(scale-1)/2,dx))
    dy=Math.max(-h*(scale-1)/2,Math.min(h*(scale-1)/2,dy))
    const xy=([x,y])=>[w/2+dx+(x-6)*u,h/2+dy+(14-y)*u]
    const [x0,y0]=xy([-180,87])
    const step=Math.max(2,Math.min(4,w/176))*Math.sqrt(scale)
    ctx.fillStyle='#405250'
    ctx.beginPath()
    for(let y=1;y<h;y+=step){
      for(let x=1;x<w;x+=step){
        const a=Math.floor((x-x0)*4/u),b=Math.floor((y-y0)*4/u)
        if(a<0||b<0||a>=1440||b>=600||pixels[4*(a+1440*b)+3]<128) continue
        ctx.moveTo(x+step*.32,y)
        ctx.arc(x,y,step*.32,0,Math.PI*2)
      }
    }
    ctx.fill()
    const [tx,ty]=xy([77.6,13])
    markers=[]
    for(const [city,point] of Object.entries(points)){
      const [x,y]=xy(cities[city])
      const color=colors[point.status]
      markers.push({x,y,city,color,...point})
      if(point.status==='Allowed'||Math.abs(tx-x)<20) continue
      ctx.lineWidth=focus===city?1.9:1
      const gradient=ctx.createLinearGradient(x,y,tx,ty)
      gradient.addColorStop(0,color+'d0')
      gradient.addColorStop(1,color+'38')
      ctx.strokeStyle=gradient
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.quadraticCurveTo((tx+x)/2,Math.min(ty,y)-Math.min(h*.34,Math.abs(x-tx)*.27),tx,ty)
      ctx.stroke()
    }
    if(markers.length) markers.push({x:tx,y:ty,city:'Bengaluru',color:'#c1fc71',target:true})
    for(const {x,y,city,color,target} of markers){
      const size=(target||focus===city?4.6:3.1)*(w<490?.76:1)
      ctx.fillStyle=color
      for(const [r,alpha] of [[4,.08],[2.4,.22],[1,1]]){
        ctx.globalAlpha=alpha
        ctx.beginPath()
        ctx.arc(x,y,size*r,0,Math.PI*2)
        ctx.fill()
      }
      if(target){
        ctx.strokeStyle=color
        ctx.beginPath()
        ctx.arc(x,y,size*2.2,0,2*Math.PI)
        ctx.stroke()
      }
    }
    if(!markers.length){
      tip.hidden=false
      tip.textContent='Run a simulation to plot events'
      tip.style.cssText='left:50%;top:50%;transform:translate(-50%,-50%)'
    }
  }
  const resize=new ResizeObserver(draw)
  resize.observe(canvas)
  root.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>{
    scale=Math.max(1,Math.min(3,scale+Number(b.dataset.zoom)*.5))
    canvas.style.touchAction=scale===1?'pan-y':'none'
    tip.hidden=true
    draw()
  })
  canvas.onpointerdown=e=>{
    if(scale>1){
      drag=[e.clientX-dx,e.clientY-dy]
      canvas.setPointerCapture(e.pointerId)
    }
    hover(e)
  }
  canvas.onpointerup=canvas.onpointercancel=()=>drag=null
  function hover(e){
    if(drag&&e.type==='pointermove'){
      dx=e.clientX-drag[0];dy=e.clientY-drag[1]
      tip.hidden=true;draw();return
    }
    const hit=markers.find(m=>Math.hypot(e.offsetX-m.x,e.offsetY-m.y)<11)
    if(!markers.length)return
    tip.hidden=!hit
    if(hit){
      tip.textContent=hit.city+' · '+(hit.target?'Demo server':hit.count+' events')
      tip.style.cssText='left:'+Math.max(4,Math.min(canvas.clientWidth-165,hit.x-65))+'px;top:'+Math.max(0,hit.y-41)+'px'
    }
    if(focus!==hit?.city){focus=hit?.city;draw()}
  }
  canvas.onpointermove=hover
  canvas.onpointerleave=()=>{if(markers.length)tip.hidden=true;focus=null;draw()}
  return ()=>resize.disconnect()
}
