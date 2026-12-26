// What only a person who signs in or is invited needs, in one chunk that useTrips.ts loads.
import './account.css'
import { actAs as act } from './data/account.ts'
import { forgetPhotos } from './uploads.ts'
export * from './data/account.ts'
export function actAs(id: string) {
  act(id)
  forgetPhotos()
}
export { add, arriveAs, contentsOf, edit, removeTrip, reread, titleOf } from './session.ts'
export { PhotoCount, PhotoField, PhotoLoss, Photos } from './screens/Photos.tsx'
export { hasChosen, sendChosen } from './uploads.ts'
export { InAccount, Notices, Shut } from './screens/InAccount.tsx'
export { Invite } from './screens/Invite.tsx'
export { NewGroupChip } from './screens/GroupPage.tsx'
