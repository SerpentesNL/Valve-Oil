// Valve Oil's USB spool tag reader for the external spool (`vo_usb_tag_reader`). No reader is plugged in until
// `VO_TAG_READER NAME=<state>` from the console sets one, with the last read it reports:
//   none           no reader
//   ready          a reader, nothing read yet
//   applied        a tag set the external spool to Generic PLA
//   unrecognized   a tag it couldn't match to a filament
//   printing       a tag held to it during a print
//   incomplete     a tag taken away before it was read
const OBJECT = 'vo_usb_tag_reader'
const READER = 'ACS ACR1552U (072f:2224)'
const LAST = {
  ready: null,
  applied: { result: 'applied', filament: 'Generic PLA', colors: ['FF0000'] },
  unrecognized: { result: 'unrecognized' },
  printing: { result: 'printing' },
  incomplete: { result: 'incomplete' },
}

export function install(fake) {
  fake.status((st) => {
    st[OBJECT] = { reader: null, last: null }
  })

  fake.scenarioCommand('VO_TAG_READER', `Fake: set the USB tag reader (NAME=none|${Object.keys(LAST).join('|')})`, 'none', (name) => {
    if (!Object.hasOwn(LAST, name)) name = 'none'
    fake.set(OBJECT, { reader: name === 'none' ? null : READER, last: LAST[name] ?? null })
    return `USB tag reader: ${name}`
  })
}
