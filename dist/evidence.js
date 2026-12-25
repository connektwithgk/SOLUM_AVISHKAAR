// Regional references are keyed to SOLUM town points, never to parcel boundaries.
const landEvidence=(()=>{
 const sources={
  sr:['APSAC · Srikakulam survey 2023','https://apsac.ap.gov.in/wp-content/uploads/2025/09/DSR-Reports/srikakulam.pdf#page=20'],
  wet:['SACON · Telineelapuram survey','https://www.sacon.in/wp-content/uploads/2015/06/TechnicalReport/mathew/105_2012%20PR105%20SrikakulamReport.pdf#page=121'],
  soil:['Srikakulam district survey','https://cdn.s3waas.gov.in/s3f899139df5e1059396431415e770c6dd/uploads/2019/07/2019073128.pdf#page=23'],
  viz:['Visakhapatnam district · 2019–20','https://visakhapatnam.ap.gov.in/demography/'],
  hills:['APSAC · Visakhapatnam 2023','https://apsac.ap.gov.in/wp-content/uploads/2025/09/DSR-Reports/visakhapatnam.pdf#page=74'],
  forest:['Visakhapatnam district','https://visakhapatnam.ap.gov.in/eco-tourism/'],
  nel:['Nellore district survey 2023','https://cdn.s3waas.gov.in/s39c82c7143c102b71c593d98d96093fde/uploads/2023/10/2023102560.pdf#page=12'],
  nSoil:['Nellore district survey 2021','https://cdn.s3waas.gov.in/s39c82c7143c102b71c593d98d96093fde/uploads/2021/09/2021092815.pdf#page=46'],
  rivers:['Nellore district profile','https://spsnellore.ap.gov.in/nellore-district-profile/'],
  wii:['Wildlife Institute of India','https://v1.wii.gov.in/eia/wildlife_database/andhra_pradesh'],
  gcc:['Greater Chennai Corporation','https://www.chennaicorporation.gov.in/gcc/department/storm-water/'],
  plan:['Chennai disaster plan 2026','https://www.chennaicorporation.gov.in/gcc/pdf/cdmp.pdf#page=4'],
  cgwb:['Central Ground Water Board','https://www.cgwb.gov.in/old_website/AQM/NAQUIM_REPORT/TAMILNADU/chennai%20Aquifer%20system.pdf#page=21'],
  tnWet:['Tamil Nadu Wetlands Authority','https://www.tnswa.tn.gov.in/ramsar-site-information.php?token=Pallikaranai-Marsh-Reserve-Forest'],
  seismic:['Ministry of Earth Sciences · 2017','https://www.pib.gov.in/PressReleasePage.aspx?PRID=1496241&lang=2&reg=3'],
  ap:['AP MeeBhoomi','https://meebhoomi.ap.gov.in/'],tn:['Tamil Nadu land records','https://eservices.tn.gov.in/'],
  india:['State land record directory','https://www.dilrmp.gov.in/dilrmpold/State-RoR-Web'],
  water:['ISRO Bhuvan','https://bhuvanmaps.nrsc.gov.in/'],env:['Wetlands of India','https://indianwetlands.in/wetland-map/'],
  flood:['NRSC flood atlas','https://bhuvan-app1.nrsc.gov.in/disaster/usrtasks/flood_hz/flood_hz.php'],
  quake:['National Center for Seismology','https://seismo.gov.in/seismic-hazard-microzonation'],
  height:['Open-Meteo · Copernicus DEM','https://open-meteo.com/en/docs/elevation-api'],
  rain:['Open-Meteo · ERA5','https://open-meteo.com/en/docs/historical-weather-api']
 };
 const district={
  flood:['Srikakulam district averaged 1,115 mm of rain annually over 2000–2021.','sr'],
  soil:['The district includes red loams and coastal alluvial soils.','soil']
 };
 const profiles={
  Tekkali:{...district,flood:['The Tekkali rainfall map shows 1,216 mm annually for 2000–2021.','sr'],
   water:['Telineelapuram wetland is documented in Tekkali mandal.','wet'],
   env:['The surveyed wetland provides feeding habitat for pelicans and painted storks.','wet']},
  Srikakulam:district,
  Chennai:{flood:['Flat terrain and tides contribute to monsoon waterlogging in Chennai.','gcc'],
   water:['The Adyar, Cooum and Kosasthalaiyar form part of the city drainage system.','plan'],
   soil:['The wider Chennai aquifer contains marine, estuarine and river deposits.','cgwb'],
   terrain:['City land averages about 2 m above mean sea level. Individual levels vary.','gcc'],
   env:['Pallikaranai Marsh is a documented wetland in Chennai.','tnWet']},
  Visakhapatnam:{flood:['The 2019–20 district profile lists normal annual rain of 1,117.7 mm.','viz'],
   soil:['Red loam predominated in 69.9% of villages in the district profile.','viz'],
   terrain:['The district survey identifies the Kailasa and Yarada hill ranges.','hills'],
   env:['Kambalakonda Wildlife Sanctuary is in the Visakhapatnam area.','forest']},
  Nellore:{flood:['District rainfall averaged 971 mm per year over 1997–2021.','nel'],
   water:['The district profile lists the Pennar, Swarnamukhi and Kalangi rivers.','rivers'],
   soil:['The 2021 survey identified black, red and sandy soils across the district.','nSoil'],
   env:['The wildlife inventory lists Pulicat Lake Sanctuary under Nellore.','wii']}
 };
 const zones={Chennai:'III',Nellore:'III',Visakhapatnam:'II',Coimbatore:'III',Delhi:'IV',Bengaluru:'II',Bhubaneswar:'III',Hyderabad:'II',Bhuj:'V',Puducherry:'II',Kolkata:'III',Madurai:'II',Mumbai:'III',Vijayawada:'III'};
 function nearby([x,y],presets){
   return Object.keys(presets).find(key=>{
     const [a,b]=presets[key];
     return Math.hypot((x-a)*Math.cos(y*Math.PI/180),y-b)*111.2<=5
   })
 }
 function assess(point,presets,extra){
   const town=nearby(point,presets),profile={...profiles[town]};
   const state=['Tekkali','Visakhapatnam','Nellore','Srikakulam','Tirupati','Kakinada','Vijayawada'].includes(town)?'ap':['Chennai','Madurai','Coimbatore'].includes(town)?'tn':'india';
   if(zones[town])profile.quake=[town+' was listed in Zone '+zones[town]+' in 2017. Check current design standards.','seismic'];
   if(extra.rain&&!profile.flood)profile.flood=['2025 precipitation was '+extra.rain+' on the ERA5 grid. No flood extent was measured.','rain'];
   if(extra.height&&!profile.terrain)profile.terrain=[extra.height+' at the pin in a 90 m surface grid. This includes surface features.','height'];
   const rows=[
    ['Flood & waterlogging','flood','Flood levels missing','Get flood marks, drainage plans and surveyed plot levels.','flood'],
    ['Water bodies & buffers','water','Boundary missing','Compare the survey plan with waterway boundaries and buffer rules.','water'],
    ['Soil & foundation','soil','Soil test missing','Request borehole logs and a foundation study from a geotechnical engineer.'],
    ['Terrain & access','terrain','Survey missing','Survey slopes, road connections, site levels and emergency access.'],
    ['Land use & approvals','title','Records missing','Match ownership, land use and approvals to the parcel survey number.',state],
    ['Environmental constraints','env','Limits unverified','Check official wetland, coastal and protected-area boundaries.','env'],
    ['Seismic design','quake','Review missing','Ask a structural engineer to verify the design zone and soil response.','quake']
   ].map(([label,key,status,step,portal])=>{
     const [finding,source]=profile[key]||['No matched regional record in this edition.'];
     return {label,status,step,finding,source,portal}
   });
   return {town,rows,extra}
 }
 async function lookup([x,y],signal){
   const query='latitude='+y.toFixed(5)+'&longitude='+x.toFixed(5);
   const get=async url=>{
     const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
     if(!res.ok)throw Error('Unavailable');
     return res.json()
   };
   const [h,r]=await Promise.allSettled([
     get('https://api.open-meteo.com/v1/elevation?'+query),
     get('https://archive-api.open-meteo.com/v1/archive?'+query+'&start_date=2025-01-01&end_date=2025-12-31&daily=precipitation_sum&models=era5&timezone=Asia%2FKolkata')
   ]);
   const elevation=h.value?.elevation?.[0],days=r.value?.daily?.precipitation_sum;
   const height=Number.isFinite(elevation)&&elevation>=-500&&elevation<9000?Math.round(elevation)+' m':null;
   const rain=days?.length===365&&days.every(d=>Number.isFinite(d)&&d>=0)&&r.value.daily_units?.precipitation_sum==='mm'?Math.round(days.reduce((a,b)=>a+b,0))+' mm':null;
   return {height,rain,requested:true}
 }
 return {assess,sources,lookup}
})();
