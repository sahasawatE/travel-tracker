import type { Group } from '../data/groups.ts'
import { hasArrived } from '../data/invitation.ts'
import { accountPath, go, groupPath, movePath } from '../nav.ts'
import { onShutRead, onTold } from '../session.ts'
import type { Trips } from '../useTrips.ts'
import { Account } from './Account.tsx'
import type { BackupProps } from './Backup.tsx'
import { GroupPage, NewGroup, NoGroup } from './GroupPage.tsx'
import { MoveTrips } from './MoveTrips.tsx'
import { UploadNotices } from './Photos.tsx'
import { Close, Notice } from './pieces.tsx'

const toMove = () => go(movePath, '#move')
const stillOnDevice = ({ onDevice }: Trips) => onDevice?.trips.length ? `มี ${onDevice.trips.length} ทริปอยู่ในเครื่องนี้ ยังไม่ได้ย้ายขึ้นบัญชี` : undefined

type Props = {
  path: string
  data: Trips
  local: Group[]
  backup: BackupProps
  say: (text: string) => void
  fail: (key: string, text?: string, group?: string) => void // told on the map too
  onSignOut: () => void
}
/** The screens that only a person who is signed in can open. */
export function InAccount({ path, data, local, backup: file, say, fail, onSignOut }: Props) {
  const backup = { ...file, about: 'ไฟล์มีทุกทริปที่เห็นในบัญชีนี้ แต่ไม่มีรูป นำเข้าได้ที่หน้าบัญชี' }
  const me = data.me!, book = data.book!, still = stillOnDevice(data), { onImport, onAddCopies } = data.onDevice!.backup
  if (path === movePath) return <MoveTrips me={me} local={local} trips={data.onDevice!.trips} recount={data.onDevice!.refresh} />
  if (path === accountPath) return <Account me={me} groups={book.groups} trips={book.trips} onDevice={still} onMove={toMove} backup={{ ...backup, onImport, onAddCopies }} onSignOut={onSignOut} />
  if (path === '/g/new') return <NewGroup say={say} fail={fail} />
  const group = book.groups.find(g => groupPath(g.id) === path)
  if (!group) return <NoGroup key={path} trouble={!!data.trouble} />
  return <GroupPage key={path} {...{ me, group, book, backup, say, fail }} joined={hasArrived(group.id) && (
    <div className="still">
      <p role="status">เข้ากลุ่มแล้ว ทริปของกลุ่มอยู่บนแผนที่ของคุณด้วย</p>
      {still && <>
        <p>{still}</p>
        <button type="button" id="move" className="primary" onClick={toMove}>ย้ายขึ้นบัญชี</button>
      </>}
    </div>
  )} />
}

/** On the map. toTitle: for a change that takes away the button that has the focus. */
export function Notices({ data, toSignIn, toTitle }: { data: Trips; toSignIn?: () => void; toTitle: (change: () => void) => void }) {
  const still = stillOnDevice(data)
  return <>
    <UploadNotices trips={data.trips} />
    {toSignIn && <Notice text={data.waiting ?? 'หมดเวลาเข้าสู่ระบบแล้ว ข้อมูลที่เห็นอาจไม่ใช่ล่าสุด'} action="เข้าสู่ระบบอีกครั้ง" id="sign-in" onAction={toSignIn} />}
    {!!data.book?.unreadable.length && <p className="notice">อ่าน {data.book.unreadable.length} รายการในบัญชีไม่ได้ ข้อมูลยังเก็บอยู่ในบัญชี</p>}
    {still && !data.told && <Notice text={still} action="ย้ายขึ้นบัญชี" id="move" onAction={toMove} onClose={() => toTitle(onTold)} />}
  </>
}

/** Above whatever screen is open: groups that somebody else has closed to this person. */
export const Shut = ({ names, toTitle }: { names: string[]; toTitle: (change: () => void) => void }) => (
  <div className="shut">
    <div role="alert">{names.map((name, i) => <p key={i}>กลุ่ม<bdi>{name}</bdi>ไม่เปิดให้คุณแล้ว</p>)}<p>คุณไม่ได้อยู่ในกลุ่ม หรือกลุ่มถูกลบ ทริปของกลุ่มจึงไม่แสดงแล้ว</p></div>
    <Close onClick={() => toTitle(onShutRead)} />
  </div>
)
