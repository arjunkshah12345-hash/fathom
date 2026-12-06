// Each scene is painted on a low-resolution grid and enlarged with nearest-neighbor scaling.
(() => {
  const glyphs = {
    F:['111111','110000','110000','111110','110000','110000','110000'],
    A:['011110','110011','110011','111111','110011','110011','110011'],
    T:['111111','001100','001100','001100','001100','001100','001100'],
    H:['110011','110011','110011','111111','110011','110011','110011'],
    O:['011110','110011','110011','110011','110011','110011','011110'],
    M:['110011','111111','111111','110011','110011','110011','110011']
  };
  const logo = document.querySelector('#logo');
  logo.width=130; logo.height=28;
  const pen=logo.getContext('2d');
  for(const [dx,dy,color] of [[1,4,'#1c4c63'],[0,3,'#f26486'],[2,1,'#20afc7'],[1,0,'#fff8d8']]){
    let x=3;
    for(const letter of 'FATHOM'){
      const rows=glyphs[letter];
      rows.forEach((row,y)=>[...row].forEach((pixel,i)=>{
        if(pixel==='1'){pen.fillStyle=color;pen.fillRect(x+i*3+dx,2+y*3+dy,3,3);}
      }));
      x+=rows[0].length*3+3;
    }
  }
  // A two-port survey sub, drawn on the same pixel grid as the surface boat.
  const vessel=document.querySelector('#sub').getContext('2d');
  const metal='#173448',brass='#e8a252',light='#ffe09a',shade='#ac6044';
  function block(x,y,w,h,color){vessel.fillStyle=color;vessel.fillRect(x,y,w,h);}
  block(19,4,12,5,metal);block(21,3,8,2,metal);block(22,5,6,2,brass);
  block(26,1,2,3,metal);block(26,0,5,2,light);
  block(3,9,2,12,metal);block(2,8,4,4,brass);block(2,18,4,4,shade);
  block(5,13,5,4,shade);
  for(const [y,x,width,color] of [[8,15,24,metal],[9,12,30,brass],[10,10,34,light],
    [11,9,36,brass],[12,8,38,brass],[13,8,39,brass],[14,8,40,brass],[15,8,40,brass],
    [16,8,39,brass],[17,9,37,shade],[18,10,34,shade],[19,12,30,shade],[20,15,24,metal]]){
    block(x,y,width,1,color);
  }
  for(const x of [18,31]){
    block(x,10,7,8,metal);block(x-1,12,9,4,metal);
    block(x+1,11,5,6,'#3b9ac0');block(x,12,7,3,'#69d1df');block(x+1,12,2,2,'#e6ffff');
  }
  block(46,13,3,4,light);block(16,21,3,2,metal);block(35,21,3,2,metal);
  block(13,23,28,2,metal);block(40,22,3,2,metal);
  function paint(canvas,scene){
    const w=Math.ceil(canvas.clientWidth/3),h=Math.ceil(canvas.clientHeight/3);
    if(!w||!h)return;
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');
    let seed=707;
    const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646;
    const rect=(x,y,a,b,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),a,b);};
    function polygon(points,c){ctx.fillStyle=c;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();}
    if(scene==='sky'){
      const sunX=w*.83,sunY=h*.24;
      for(let y=-13;y<=13;y++){const half=Math.floor(Math.sqrt(169-y*y));rect(sunX-half,sunY+y,half*2,1,y>7?'#ffcf83':'#ffe5a0');}
      const cloud=(x,y,s)=>{
        for(const [ox,oy,a,b] of [[0,8,64,4],[7,5,45,5],[14,1,18,6],[19,-2,9,4],[34,2,10,5],[48,6,10,4]]){
          rect(x+ox*s,y+oy*s,Math.ceil(a*s),Math.ceil(b*s),'#fff4da');
        }
        rect(x+6*s,y+11*s,52*s,2*s,'#d2e7e5');
      };
      cloud(w*.07-18,h*.19,1);cloud(w*.56,h*.05,.57);cloud(w*.9,h*.49,.83);cloud(-28,h*.55,.7);
      for(let x=0;x<w;x+=2){const k=8+4*Math.sin(x/19)+3*Math.sin(x/8);rect(x,h-k,2,k+1,'#acd9d9');}
      const base=h-10;
      rect(0,base,w,10,'#72c2cf');
      for(let i=0;i<w;i++){rect(rand()*w,base+rand()*10,2+rand()*8,1,rand()>.45?'#b5e5db':'#549fb5');}
      const bx=Math.round(w*(w<170?.16:.24)),by=base-3;
      const ship=(x,y,a,b,c)=>rect(bx+x,by+y,a,b,c);
      ship(-18,0,42,2,'#24465b');ship(-16,2,38,2,'#24465b');ship(-13,4,32,1,'#df745e');
      ship(-9,-5,17,5,'#ebae78');ship(-10,-6,20,2,'#365568');ship(-6,-4,4,3,'#355362');ship(0,-4,4,3,'#355362');
      ship(8,-18,1,18,'#304e60');ship(0,-18,8,2,'#ea735e');ship(-3,-16,10,2,'#e98770');ship(16,-3,1,3,'#345469');
      for(let i=0;i<3;i++){
        const x=bx+30+i*7,y=by-20-i%2*5;
        rect(x,y,2,1,'#537c89');rect(x+2,y+1,1,1,'#537c89');rect(x+3,y,2,1,'#537c89');
      }
    }else{
      const rulerMax=7200;
      const depthM=Math.max(0,Math.min(rulerMax,parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--depth-m'))||0));
      const pxPerM=h/Math.min(900,Math.max(520,rulerMax*.09));
      const windowTop=depthM-220,windowBottom=depthM+680;
      for(let m=Math.floor(windowTop/100)*100;m<=windowBottom;m+=100){
        const y=(m-windowTop)*pxPerM;
        if(y<-4||y>h+4)continue;
        const major=m%500===0;
        rect(0,y,major?10:6,1,major?'#6eb8c8bb':'#4a8ca066');
        if(major&&y>8&&y<h-12)rect(11,y-2,1,4,'#6eb8c855');
      }
      for(let i=0;i<w*h/325;i++)rect(rand()*w,rand()*h,1,1,'rgba(163,224,226,.23)');
      for(let i=0;i<12;i++){
        const x=rand()*w,y=rand()*h;
        rect(x,y,4,1,'#20506a');rect(x+1,y-1,2,1,'#20506a');rect(x-2,y-1,1,3,'#20506a');
      }
      // Rock shelves and ribbon kelp silhouette the edges of the trench.
      for(const side of [0,1]){
        const edge=side?w:0, sign=side?-1:1;
        for(let i=0;i<4;i++){
          const x=edge+sign*i*11,y=h-4-i*3;
          for(let j=0;j<16+i*3;j++){
            const bend=Math.round(3*Math.sin(j/4+i));
            rect(x+bend,y-j,2,2,'#225668');
            if(j%5===0)rect(x+bend+(j%2?-3:2),y-j-2,3,3,'#33747a');
          }
        }
      }
      // Layered reef and branching corals frame the controls.
      for(let x=0;x<w;x+=2){
        const crest=4+4*Math.sin(x/13)+3*Math.cos(x/6);
        rect(x,h-crest,2,crest+1,'#173d52');
      }
      function branch(x,y,length,dir,level,color){
        for(let i=0;i<length;i++){x+=i%3===0?dir:0;y--;rect(x,y,level+1,2,color);
          if(level&&i===Math.floor(length*.53)){branch(x,y,Math.floor(length*.6),dir===0?(rand()>.5?1:-1):-dir,level-1,color);}
        }
      }
      for(let i=0;i<26;i++){
        const x=i%2?rand()*w*.14:w-rand()*w*.15;
        branch(x,h-3,6+Math.floor(rand()*18),Math.floor(rand()*3)-1,2,i%4===0?'#a36070':'#296476');
      }
      polygon([[0,h],[0,h-4],[10,h-6],[24,h-3],[41,h-4],[52,h]],'#0c2337');
    }
  }
  const scenes=new Map();
  for(const [id,scene] of [['seascape','sky'],['water','water']]){
    const canvas=document.getElementById(id);
    scenes.set(id,()=>paint(canvas,scene));
    new ResizeObserver(()=>paint(canvas,scene)).observe(canvas);
  }
  document.addEventListener('fathom-depth',()=>scenes.get('water')?.());
})();
