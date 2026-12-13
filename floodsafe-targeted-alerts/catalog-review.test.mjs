import {reviewCatalog} from './catalog-review.mjs';
function runTests(fn){
 const s={stationSeriesId:1,dataSource:"dhm",dataSourceId:22,point:{type:"Point",coordinates:[85.3,27.7]}},c={id:2,is_activated:true,provider_1:"DHM",provider_1_id:22,river_name:"Synthetic river",river_basin:"Synthetic",corrected_point:{type:"Point",coordinates:[85.3001,27.7001]}};
 const cases=[[[s],[c],1],[[s],[{...c,provider_1_id:23}],0],[[s],[{...c,provider_1:"other"}],0],[[s],[{...c,is_activated:false}],0],[[s],[{...c,corrected_point:{type:"Point",coordinates:[86,28]}}],0],[[s],[c,{...c,id:3}],0],[[s,s],[c],0],[[s,{...s,stationSeriesId:2}],[c],0],[[s],[{...c,corrected_point:null}],0],[[s],[{...c,river_name:""}],0],[[s],[{...c,provider_1_id:null,provider_2:"dhm",provider_2_id:22}],1]];
 for(const [a,b,n] of cases){const r=fn(a,b);if(r.reviewCandidates.length!==n||r.dispatchAllowed!==false||r.reviewCandidates.some(x=>x.affectedReachVerified!==false))throw Error("test failed")}
 return cases.length;
}
console.log(runTests(reviewCatalog)+' synthetic catalog tests passed');
