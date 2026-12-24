import { Component, type ReactNode } from 'react'
import { href } from '../nav.ts'

/** Shown in place of the app after a render error, which would else leave the page blank. It touches no trips. */
export class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="oops" role="alert">
        <p>เกิดข้อผิดพลาด แสดงหน้านี้ไม่ได้</p>
        <p>ทริปที่บันทึกไว้ไม่ได้ถูกลบ</p>
        <button type="button" onClick={() => location.reload()}>โหลดใหม่</button>
        <a href={href('/')}>กลับไปที่แผนที่</a>
      </div>
    )
  }
}
