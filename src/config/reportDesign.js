// Reference-led decorative palette, separate from reading/validation rules.
export function getGlassDesign(theme='saffron'){
  const teal=theme==='teal';
  return {
    header:teal?['#151b3e','#0e3b68','#0d7685']:['#d38b42','#b85418','#e89e4c'],
    title:teal?'#ffe082':'#fffdf7',
    plaque:teal?['#264b82','#152c54','#1d5f7a']:['#e8a85c','#b85e19','#cf7628'],
    badge:teal?['#2563eb','#1d4ed8','#0e7490']:['#ea8d35','#c25115','#9a3412'],
    kpis:teal?[
      ['#0891b2','#0e4f6e','#112d46'],['#2563eb','#1e3a8a','#172042'],['#059669','#065f46','#043f32'],
      ['#7c3aed','#4c1d95','#281452'],['#9333ea','#6b21a8','#3d1352'],['#0284c7','#075985','#08334e'],
    ]:[
      ['#e07a24','#b44d12','#7c2d0b'],['#d95b38','#9e341b','#691d0e'],['#c78d2c','#8f5e14','#5c3a09'],
      ['#8e4977','#5e274e','#3d1532'],['#c2642d','#8a3d14','#592308'],['#786153','#4f3d33','#33261f'],
    ],
    losses:teal?[
      ['#0d9488','#115e59','#063936'],['#0284c7','#0369a1','#0b3c5d'],['#e49a4d','#c86d1d','#8f440b'],
    ]:[
      ['#b86e28','#854812','#572c08'],['#c85a32','#913517','#5e1e0a'],['#e49a4d','#c26418','#873d08'],
    ],
    sections:teal?[
      ['#2b6cb0','#1e4e8c','#153766'],['#6b46c1','#4c2d96','#321b69'],['#0d9488','#0f766e','#0b4f4a'],['#475569','#334155','#1e293b'],
    ]:[
      ['#c97228','#964911','#6e3108'],['#844d75','#5b2e50','#3d1b35'],['#b87e2e','#855515','#59360a'],['#6e5a4f','#4d3d34','#332720'],
    ],
    table:teal?['#282454','#1b2a52','#121d3d']:['#7c3a12','#5c280b','#3d1805'],
    stripe:teal?'#edf5ff':'#fff5eb',
    subtotal:teal?['#1e6078','#134156','#0c2b3b']:['#9c511b','#70340c','#4d2105'],
    paper:teal?'#f2f7fd':'#fffaf5',
    // Logo plate tint: cool glass for Teal, warm ivory for Kesariya — one source
    // for the app header mark, canvas report logos, PDF icon plate and print icons.
    plate:teal?['#ffffff','#e3edf5']:['#ffffff','#eeeae3'],
  };
}
export const glassGradient=colors=>`linear-gradient(162deg,rgba(255,255,255,.32) 0%,rgba(255,255,255,.08) 42%,rgba(0,0,0,.14) 100%),linear-gradient(115deg,${colors.join(',')})`;
