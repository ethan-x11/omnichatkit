import {startSite} from "./servers";

export default function setup(){
  return startSite(3143,{OMNI_LOCAL:"0"});
}
