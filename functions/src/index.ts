import {setGlobalOptions} from "firebase-functions";

export {explainHand} from "./coach";

setGlobalOptions({maxInstances: 10});
