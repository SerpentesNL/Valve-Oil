# Design

## Reading on

A slot read takes pages 4 to 35, 128 bytes, in eight `READ`s. It reads on only when the first NDEF message's first record is `application/json`, a MIME record, and the message's TLV length runs past what was read, and then only to the end of the message, capped at an NTAG216's last user page. A QIDI block or another vendor's data never starts that way, so none of them reads a page more. OpenSpool's basic record takes two more `READ`s. A tag that stops answering during the extra reads reads as no tag, as it does in the first eight, so QIDI keeps polling.

## Decoding

The record is JSON whose `protocol` is `openspool`. `type` and a valid `color_hex` are required. `subtype` and `additional_color_hexes` come from the Snapmaker U1 extension. Writers differ on a leading `#` and on numbers versus strings, so both are accepted, and an 8-digit color is taken as RRGGBBAA.

The material is `type subtype`, or the subtype alone when it already names the type (`PLA+`, `Rapid PLA+`). The lookup tries the brand's filament of that name, then the brand's filament named by the subtype alone, then the brand's plain filament of the type, then Generic's, as for other vendor tags. The second step lets a written tag find filaments such as `QIDI WOOD Rapido`, whose type is PLA.

## Writing

The writer puts the entry's vendor in `brand`, its type in `type`, and what follows the vendor and type in its name in `subtype`. A test checks that every filament Valve Oil ships reads back as itself, and that the largest record, four colors, fits an NTAG215. Temperatures are written as strings, as the base spec's example has them. The record goes after page 3's capability container, which must be NDEF's (`E1`) and big enough, on an NTAG whose AUTH0 and lock bits leave the pages free.

Page 4 holds the message's TLV length. The write sets it to an empty message first, writes the rest, and writes page 4 last. A tag that leaves mid-write then reads as blank, which may be written, rather than as unknown data, which may not. To allow that, a blank tag ignores whatever follows the terminator after an empty message. The read-back compares every byte and then decodes the record, so the write's result names the filament the Box will set.

The format remembered between writes is a Valve Oil UI setting in Moonraker's database, `valve_oil_ui` `box.tag_format`, which VO UI and the VO screen both read and post. Klipper only takes `FORMAT=`.
