/* Controlli di scrittura condivisi da tutte le lobby, anche nelle finestre mobili. */
(() => {
  "use strict";

  // Le scelte recenti rimangono in memoria soltanto finché la lobby è aperta.
  /* Dati Unicode Emoji 18.0, https://unicode.org/Public/emoji/latest/emoji-test.txt
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 1991-2026 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.
  */
  const gruppi = {
    Recenti: [],
    Faccine: [
      "😀 😃 😄 😁 😆 😅 😂 🤣 😊 🙂 🙃 😉 😇 🥰 😍 🤩 😘 😗 ☺️ 😚 😙 🥲 😋 😛",
      "😜 🤪 😝 😎 🤓 🥳 🤗 🤭 🤔 🫡 🫠 🫫 🤑 🫢 🫣 🤫 🤐 🤨 😐 😑 😶 🫥 😶‍🌫️ 😏",
      "😒 🙄 😬 😮‍💨 🤥 🫨 🙂‍↔️ 🙂‍↕️ 😌 😔 😪 🤤 😴 🫩 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵",
      "😵‍💫 🤯 🤠 🥸 🧐 😕 🫤 😟 🙁 ☹️ 😮 😯 😲 😳 🫪 🥺 🥹 😦 😧 😨 😰 😥 😢 😭",
      "😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽 👾 🤖",
      "😺 😸 😹 😻 😼 😽 🙀 😿 😾 💌 ❣️ ❤️‍🔥 ❤️‍🩹 🩷 🩵 🩶 💋 💢 🫯 💥 💫 💦 💨 🕳️",
      "💬 👁️‍🗨️ 🗨️ 🗯️ 💭 💤 👋 🤚 🖐️ ✋ 🖖 🫱 🫲 🫳 🫴 🫷 🫸 👌 🤌 🤏 ✌️ 🤞 🫰 🤟",
      "🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 🫵 👍 👎 🫹 🫺 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏",
      "✍️ 💅 🤳 💪 🦾 🦿 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 🫦 👶 🧒 👦",
      "👧 🧑 👱 👨 🧔 🧔‍♂️ 🧔‍♀️ 👨‍🦰 👨‍🦱 👨‍🦳 👨‍🦲 👩 👩‍🦰 🧑‍🦰 👩‍🦱 🧑‍🦱 👩‍🦳 🧑‍🦳 👩‍🦲 🧑‍🦲 👱‍♀️ 👱‍♂️ 🧓 👴",
      "👵 🙍 🙍‍♂️ 🙍‍♀️ 🙎 🙎‍♂️ 🙎‍♀️ 🙅 🙅‍♂️ 🙅‍♀️ 🙆 🙆‍♂️ 🙆‍♀️ 💁 💁‍♂️ 💁‍♀️ 🙋 🙋‍♂️ 🙋‍♀️ 🧏 🧏‍♂️ 🧏‍♀️ 🙇 🙇‍♂️",
      "🙇‍♀️ 🤦 🤦‍♂️ 🤦‍♀️ 🤷 🤷‍♂️ 🤷‍♀️ 🧑‍⚕️ 👨‍⚕️ 👩‍⚕️ 🧑‍🎓 👨‍🎓 👩‍🎓 🧑‍🏫 👨‍🏫 👩‍🏫 🧑‍⚖️ 👨‍⚖️ 👩‍⚖️ 🧑‍🌾 👨‍🌾 👩‍🌾 🧑‍🍳 👨‍🍳",
      "👩‍🍳 🧑‍🔧 👨‍🔧 👩‍🔧 🧑‍🏭 👨‍🏭 👩‍🏭 🧑‍💼 👨‍💼 👩‍💼 🧑‍🔬 👨‍🔬 👩‍🔬 🧑‍💻 👨‍💻 👩‍💻 🧑‍🎤 👨‍🎤 👩‍🎤 🧑‍🎨 👨‍🎨 👩‍🎨 🧑‍✈️ 👨‍✈️",
      "👩‍✈️ 🧑‍🚀 👨‍🚀 👩‍🚀 🧑‍🚒 👨‍🚒 👩‍🚒 👮 👮‍♂️ 👮‍♀️ 🕵️ 🕵️‍♂️ 🕵️‍♀️ 💂 💂‍♂️ 💂‍♀️ 🥷 👷 👷‍♂️ 👷‍♀️ 🫅 🤴 👸 👳",
      "👳‍♂️ 👳‍♀️ 👲 🧕 🤵 🤵‍♂️ 🤵‍♀️ 👰 👰‍♂️ 👰‍♀️ 🤰 🫃 🫄 🤱 👩‍🍼 👨‍🍼 🧑‍🍼 👼 🎅 🤶 🧑‍🎄 🦸 🦸‍♂️ 🦸‍♀️",
      "🦹 🦹‍♂️ 🦹‍♀️ 🧙 🧙‍♂️ 🧙‍♀️ 🧚 🧚‍♂️ 🧚‍♀️ 🧛 🧛‍♂️ 🧛‍♀️ 🧜 🧜‍♂️ 🧜‍♀️ 🧝 🧝‍♂️ 🧝‍♀️ 🧞 🧞‍♂️ 🧞‍♀️ 🧟 🧟‍♂️ 🧟‍♀️",
      "🧌 🫈 💆 💆‍♂️ 💆‍♀️ 💇 💇‍♂️ 💇‍♀️ 🚶 🚶‍♂️ 🚶‍♀️ 🚶‍➡️ 🚶‍♀️‍➡️ 🚶‍♂️‍➡️ 🧍 🧍‍♂️ 🧍‍♀️ 🧎 🧎‍♂️ 🧎‍♀️ 🧎‍➡️ 🧎‍♀️‍➡️ 🧎‍♂️‍➡️ 🧑‍🦯",
      "🧑‍🦯‍➡️ 👨‍🦯 👨‍🦯‍➡️ 👩‍🦯 👩‍🦯‍➡️ 🧑‍🦼 🧑‍🦼‍➡️ 👨‍🦼 👨‍🦼‍➡️ 👩‍🦼 👩‍🦼‍➡️ 🧑‍🦽 🧑‍🦽‍➡️ 👨‍🦽 👨‍🦽‍➡️ 👩‍🦽 👩‍🦽‍➡️ 🏃 🏃‍♂️ 🏃‍♀️ 🏃‍➡️ 🏃‍♀️‍➡️ 🏃‍♂️‍➡️ 🧑‍🩰",
      "💃 🕺 🕴️ 👯 👯‍♂️ 👯‍♀️ 🧖 🧖‍♂️ 🧖‍♀️ 🧗 🧗‍♂️ 🧗‍♀️ 🤺 🏇 ⛷️ 🏂 🏌️ 🏌️‍♂️ 🏌️‍♀️ 🏄 🏄‍♂️ 🏄‍♀️ 🚣 🚣‍♂️",
      "🚣‍♀️ 🏊 🏊‍♂️ 🏊‍♀️ ⛹️ ⛹️‍♂️ ⛹️‍♀️ 🏋️ 🏋️‍♂️ 🏋️‍♀️ 🚴 🚴‍♂️ 🚴‍♀️ 🚵 🚵‍♂️ 🚵‍♀️ 🤸 🤸‍♂️ 🤸‍♀️ 🤼 🤼‍♂️ 🤼‍♀️ 🤽 🤽‍♂️",
      "🤽‍♀️ 🤾 🤾‍♂️ 🤾‍♀️ 🤹 🤹‍♂️ 🤹‍♀️ 🧘 🧘‍♂️ 🧘‍♀️ 🛀 🛌 🧑‍🤝‍🧑 👭 👫 👬 💏 👩‍❤️‍💋‍👨 👨‍❤️‍💋‍👨 👩‍❤️‍💋‍👩 💑 👩‍❤️‍👨 👨‍❤️‍👨 👩‍❤️‍👩",
      "👨‍👩‍👦 👨‍👩‍👧 👨‍👩‍👧‍👦 👨‍👩‍👦‍👦 👨‍👩‍👧‍👧 👨‍👨‍👦 👨‍👨‍👧 👨‍👨‍👧‍👦 👨‍👨‍👦‍👦 👨‍👨‍👧‍👧 👩‍👩‍👦 👩‍👩‍👧 👩‍👩‍👧‍👦 👩‍👩‍👦‍👦 👩‍👩‍👧‍👧 👨‍👦 👨‍👦‍👦 👨‍👧 👨‍👧‍👦 👨‍👧‍👧 👩‍👦 👩‍👦‍👦 👩‍👧 👩‍👧‍👦",
      "👩‍👧‍👧 🗣️ 👤 👥 🫂 👪 🧑‍🧑‍🧒 🧑‍🧑‍🧒‍🧒 🧑‍🧒 🧑‍🧒‍🧒 👣 🫆"
    ].join(" ").split(" "),
    Natura: [
      "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐒 🦍 🦧 🐕 🦮 🐕‍🦺",
      "🐩 🐺 🦝 🐈 🐈‍⬛ 🐅 🐆 🐴 🫎 🫏 🐎 🦄 🦓 🦌 🦬 🐂 🐃 🐄 🐖 🐗 🐽 🐏 🐑 🐐",
      "🐪 🐫 🦙 🦒 🐘 🦣 🦏 🦛 🐁 🐀 🐇 🐿️ 🦫 🦔 🦇 🐻‍❄️ 🦥 🦦 🦨 🦘 🦡 🐾 🦃 🐔",
      "🐓 🐣 🐤 🐥 🐦 🐧 🕊️ 🦅 🦆 🦢 🦉 🦤 🪶 🦩 🦚 🦜 🪽 🐦‍⬛ 🪿 🐦‍🔥 🐊 🐢 🦎 🐍",
      "🐲 🐉 🦕 🦖 🐳 🐋 🐬 🫍 🦭 🐟 🐠 🐡 🦈 🐙 🐚 🪸 🪼 🦀 🦞 🦐 🦑 🦪 🐌 🦋",
      "🫌 🐛 🐜 🐝 🪲 🐞 🦗 🪳 🕷️ 🕸️ 🦂 🦟 🪰 🪱 🦠 💐 🌸 💮 🪷 🏵️ 🌹 🥀 🌺 🌻",
      "🌼 🌷 🪻 🌱 🪴 🌲 🌳 🌴 🌵 🌾 🌿 ☘️ 🍀 🍁 🍂 🍃 🪹 🪺 🍄 🪾"
    ].join(" ").split(" "),
    Cibi: [
      "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥝 🍅 🍋‍🟩 🫒 🥥 🥑 🍆 🥔 🥕",
      "🌽 🌶️ 🫑 🥒 🫝 🥬 🥦 🧄 🧅 🥜 🫘 🌰 🫚 🫛 🍄‍🟫 🫜 🍞 🥐 🥖 🫓 🥨 🥯 🥞 🧇",
      "🧀 🍖 🍗 🥩 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🫔 🥙 🧆 🥚 🍳 🥘 🍲 🫕 🥣 🥗 🍿 🧈",
      "🧂 🥫 🍱 🍘 🍙 🍚 🍛 🍜 🍝 🍠 🍢 🍣 🍤 🍥 🥮 🍡 🥟 🥠 🥡 🍦 🍧 🍨 🍩 🍪",
      "🎂 🍰 🧁 🥧 🍫 🍬 🍭 🍮 🍯 🍼 🥛 ☕ 🫖 🍵 🍶 🍾 🍷 🍸 🍹 🍺 🍻 🥂 🥃 🫗",
      "🥤 🧋 🧃 🧉 🧊 🥢 🍽️ 🍴 🥄 🔪 🫙 🏺"
    ].join(" ").split(" "),
    Giochi: [
      "🎲 ♟️ 🃏 🎯 🧩 🎮 🕹️ 🎳 🏆 🥇 🥈 🥉 ⚽ 🏀 🏈 ⚾ 🎾 🏐 🎃 🎄 🎆 🎇 🧨 ✨",
      "🎈 🎉 🎊 🎋 🎍 🎎 🎏 🎐 🎑 🧧 🎀 🎁 🎗️ 🎟️ 🎫 🎖️ 🏅 🥎 🏉 🥏 🏏 🏑 🏒 🥍",
      "🏓 🏸 🥊 🥋 🥅 ⛳ ⛸️ 🎣 🤿 🎽 🎿 🛷 🥌 🪀 🪁 🔫 🎱 🔮 🪄 🎰 🧸 🪅 🪩 🪆",
      "♠️ ♥️ ♦️ ♣️ 🀄 🎴 🎭 🖼️ 🎨 🧵 🪡 🧶 🪢"
    ].join(" ").split(" "),
    Viaggi: [
      "🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🚚 🚛 🚜 🛵 🏍️ 🚲 🚂 🚆 🌍 🌎 🌏 🌐 🗺️ 🗾",
      "🧭 🏔️ ⛰️ 🛘 🌋 🗻 🏕️ 🏖️ 🏜️ 🏝️ 🏞️ 🏟️ 🏛️ 🏗️ 🧱 🪨 🪵 🛖 🏘️ 🏚️ 🏠 🏡 🏢 🏣",
      "🏤 🏥 🏦 🏨 🏩 🏪 🏫 🏬 🏭 🏯 🏰 💒 🗼 🗽 ⛪ 🕌 🛕 🕍 ⛩️ 🕋 ⛲ ⛺ 🌁 🌃",
      "🏙️ 🌄 🌅 🌆 🌇 🌉 ♨️ 🎠 🛝 🎡 🎢 💈 🎪 🚃 🚄 🚅 🚇 🚈 🚉 🚊 🚝 🚞 🚋 🚍",
      "🚔 🚖 🚘 🛻 🦽 🦼 🛺 🛴 🛹 🛼 🚏 🛣️ 🛤️ 🛢️ ⛽ 🛞 🚨 🚥 🚦 🛑 🚧 🛙 ⚓ 🛟",
      "⛵ 🛶 🚤 🛳️ ⛴️ 🛥️ 🚢 ✈️ 🛩️ 🛫 🛬 🪂 💺 🚁 🚟 🚠 🚡 🛰️ 🚀 🛸 🛎️ 🧳 ⌛ ⏳",
      "⌚ ⏰ ⏱️ ⏲️ 🕰️ 🕛 🕧 🕐 🕜 🕑 🕝 🕒 🕞 🕓 🕟 🕔 🕠 🕕 🕡 🕖 🕢 🕗 🕣 🕘",
      "🕤 🕙 🕥 🕚 🕦 🌑 🌒 🌓 🌔 🌕 🌖 🌗 🌘 🌙 🌚 🌛 🌜 🌡️ ☀️ 🌝 🌞 🪐 ⭐ 🌟",
      "🌠 🌌 ☁️ ⛅ ⛈️ 🌤️ 🌥️ 🌦️ 🌧️ 🌨️ 🌩️ 🌪️ 🌫️ 🌬️ 🌀 🌈 🌂 ☂️ ☔ ⛱️ ⚡ ❄️ ☃️ ⛄",
      "☄️ 🪋 🔥 💧 🌊"
    ].join(" ").split(" "),
    Oggetti: [
      "💡 🔦 🔔 📣 📢 📱 💻 🖥️ ⌨️ 🎵 🎶 🎤 🎧 📷 📞 📺 📻 🔍 👓 🕶️ 🥽 🥼 🦺 👔",
      "👕 👖 🧣 🧤 🧥 🧦 👗 👘 🥻 🩱 🩲 🩳 👙 👚 🪭 👛 👜 👝 🛍️ 🎒 🩴 👞 👟 🥾",
      "🥿 👠 👡 🩰 👢 🪮 👑 👒 🎩 🎓 🧢 🪖 ⛑️ 📿 💄 💍 💎 🔇 🔈 🔉 🔊 📯 🔕 🎼",
      "🎙️ 🎚️ 🎛️ 🎷 🎺 🪊 🪗 🎸 🎹 🎻 🪕 🥁 🪘 🪇 🪈 🪉 📲 ☎️ 📟 📠 🔋 🪫 🔌 🖨️",
      "🖱️ 🖲️ 💽 💾 💿 📀 🧮 🎥 🎞️ 📽️ 🎬 📸 📹 📼 🔎 🕯️ 🏮 🪔 📔 📕 📖 📗 📘 📙",
      "📚 📓 📒 📃 📜 📄 📰 🗞️ 📑 🔖 🏷️ 🪙 💰 🪎 💴 💵 💶 💷 💸 💳 🧾 💹 ✉️ 📧",
      "📨 📩 📤 📥 📦 📫 📪 📬 📭 📮 🗳️ ✏️ ✒️ 🖋️ 🖊️ 🖌️ 🖍️ 📝 🪌 💼 📁 📂 🗂️ 📅",
      "📆 🗒️ 🗓️ 📇 📈 📉 📊 📋 📌 📍 📎 🖇️ 📏 📐 ✂️ 🗃️ 🗄️ 🗑️ 🔒 🔓 🔏 🔐 🔑 🗝️",
      "🪍 🔨 🪓 ⛏️ ⚒️ 🛠️ 🗡️ ⚔️ 💣 🪃 🏹 🛡️ 🪚 🔧 🪛 🔩 ⚙️ 🗜️ ⚖️ 🦯 🔗 ⛓️‍💥 ⛓️ 🪝",
      "🧰 🧲 🪜 🪏 ⚗️ 🧪 🧫 🧬 🔬 🔭 📡 💉 🩸 💊 🩹 🩼 🩺 🩻 🚪 🛗 🪞 🪟 🛏️ 🛋️",
      "🪑 🚽 🪠 🚿 🛁 🪤 🪒 🧴 🧷 🧹 🧺 🧻 🪣 🧼 🫧 🪥 🧽 🧯 🛒 🚬 ⚰️ 🪦 ⚱️ 🧿",
      "🪬 🗿 🪧 🪪"
    ].join(" ").split(" "),
    Simboli: [
      "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💓 💗 💖 💘 💝 💟 💯 ✅ ☑️ ✔️ ❌ ⭕",
      "❗ ❓ 🏧 🚮 🚰 ♿ 🚹 🚺 🚻 🚼 🚾 🛂 🛃 🛄 🛅 ⚠️ 🚸 ⛔ 🚫 🚳 🚭 🚯 🚱 🚷",
      "📵 🔞 ☢️ ☣️ ⬆️ ↗️ ➡️ ↘️ ⬇️ ↙️ ⬅️ ↖️ ↕️ ↔️ ↩️ ↪️ ⤴️ ⤵️ 🔃 🔄 🔙 🔚 🔛 🔜",
      "🔝 🛐 ⚛️ 🕉️ ✡️ ☸️ ☯️ ✝️ ☦️ ☪️ ☮️ 🕎 🔯 🪯 ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑",
      "♒ ♓ ⛎ 🔀 🔁 🔂 ▶️ ⏩ ⏭️ ⏯️ ◀️ ⏪ ⏮️ 🔼 ⏫ 🔽 ⏬ ⏸️ ⏹️ ⏺️ ⏏️ 🎦 🔅 🔆",
      "📶 🛜 📳 📴 ♀️ ♂️ ⚧️ ✖️ ➕ ➖ ➗ 🟰 ♾️ ‼️ ⁉️ ❔ ❕ 〰️ 💱 💲 ⚕️ ♻️ ⚜️ 🔱",
      "📛 🔰 ❎ ➰ ➿ 〽️ ✳️ ✴️ ❇️ ©️ ®️ ™️ 🫟 #️⃣ *️⃣ 0️⃣ 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ 6️⃣ 7️⃣ 8️⃣",
      "9️⃣ 🔟 🔠 🔡 🔢 🔣 🔤 🅰️ 🆎 🅱️ 🆑 🆒 🆓 ℹ️ 🆔 Ⓜ️ 🆕 🆖 🅾️ 🆗 🅿️ 🆘 🆙 🆚",
      "🈁 🈂️ 🈷️ 🈶 🈯 🉐 🈹 🈚 🈲 🉑 🈸 🈴 🈳 ㊗️ ㊙️ 🈺 🈵 🔴 🟠 🟡 🟢 🔵 🟣 🟤",
      "⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 🟫 ⬛ ⬜ ◼️ ◻️ ◾ ◽ ▪️ ▫️ 🔶 🔷 🔸 🔹 🔺 🔻 💠",
      "🔘 🔳 🔲"
    ].join(" ").split(" "),
    Bandiere: [
      "🇮🇹 🇪🇺 🇫🇷 🇩🇪 🇪🇸 🇵🇹 🇬🇧 🇨🇭 🇺🇸 🏁 🚩 🎌 🏴 🏳️ 🏳️‍🌈 🏳️‍⚧️ 🏴‍☠️ 🇦🇨 🇦🇩 🇦🇪 🇦🇫 🇦🇬 🇦🇮 🇦🇱",
      "🇦🇲 🇦🇴 🇦🇶 🇦🇷 🇦🇸 🇦🇹 🇦🇺 🇦🇼 🇦🇽 🇦🇿 🇧🇦 🇧🇧 🇧🇩 🇧🇪 🇧🇫 🇧🇬 🇧🇭 🇧🇮 🇧🇯 🇧🇱 🇧🇲 🇧🇳 🇧🇴 🇧🇶",
      "🇧🇷 🇧🇸 🇧🇹 🇧🇻 🇧🇼 🇧🇾 🇧🇿 🇨🇦 🇨🇨 🇨🇩 🇨🇫 🇨🇬 🇨🇮 🇨🇰 🇨🇱 🇨🇲 🇨🇳 🇨🇴 🇨🇵 🇨🇶 🇨🇷 🇨🇺 🇨🇻 🇨🇼",
      "🇨🇽 🇨🇾 🇨🇿 🇩🇬 🇩🇯 🇩🇰 🇩🇲 🇩🇴 🇩🇿 🇪🇦 🇪🇨 🇪🇪 🇪🇬 🇪🇭 🇪🇷 🇪🇹 🇫🇮 🇫🇯 🇫🇰 🇫🇲 🇫🇴 🇬🇦 🇬🇩 🇬🇪",
      "🇬🇫 🇬🇬 🇬🇭 🇬🇮 🇬🇱 🇬🇲 🇬🇳 🇬🇵 🇬🇶 🇬🇷 🇬🇸 🇬🇹 🇬🇺 🇬🇼 🇬🇾 🇭🇰 🇭🇲 🇭🇳 🇭🇷 🇭🇹 🇭🇺 🇮🇨 🇮🇩 🇮🇪",
      "🇮🇱 🇮🇲 🇮🇳 🇮🇴 🇮🇶 🇮🇷 🇮🇸 🇯🇪 🇯🇲 🇯🇴 🇯🇵 🇰🇪 🇰🇬 🇰🇭 🇰🇮 🇰🇲 🇰🇳 🇰🇵 🇰🇷 🇰🇼 🇰🇾 🇰🇿 🇱🇦 🇱🇧",
      "🇱🇨 🇱🇮 🇱🇰 🇱🇷 🇱🇸 🇱🇹 🇱🇺 🇱🇻 🇱🇾 🇲🇦 🇲🇨 🇲🇩 🇲🇪 🇲🇫 🇲🇬 🇲🇭 🇲🇰 🇲🇱 🇲🇲 🇲🇳 🇲🇴 🇲🇵 🇲🇶 🇲🇷",
      "🇲🇸 🇲🇹 🇲🇺 🇲🇻 🇲🇼 🇲🇽 🇲🇾 🇲🇿 🇳🇦 🇳🇨 🇳🇪 🇳🇫 🇳🇬 🇳🇮 🇳🇱 🇳🇴 🇳🇵 🇳🇷 🇳🇺 🇳🇿 🇴🇲 🇵🇦 🇵🇪 🇵🇫",
      "🇵🇬 🇵🇭 🇵🇰 🇵🇱 🇵🇲 🇵🇳 🇵🇷 🇵🇸 🇵🇼 🇵🇾 🇶🇦 🇷🇪 🇷🇴 🇷🇸 🇷🇺 🇷🇼 🇸🇦 🇸🇧 🇸🇨 🇸🇩 🇸🇪 🇸🇬 🇸🇭 🇸🇮",
      "🇸🇯 🇸🇰 🇸🇱 🇸🇲 🇸🇳 🇸🇴 🇸🇷 🇸🇸 🇸🇹 🇸🇻 🇸🇽 🇸🇾 🇸🇿 🇹🇦 🇹🇨 🇹🇩 🇹🇫 🇹🇬 🇹🇭 🇹🇯 🇹🇰 🇹🇱 🇹🇲 🇹🇳",
      "🇹🇴 🇹🇷 🇹🇹 🇹🇻 🇹🇼 🇹🇿 🇺🇦 🇺🇬 🇺🇲 🇺🇳 🇺🇾 🇺🇿 🇻🇦 🇻🇨 🇻🇪 🇻🇬 🇻🇮 🇻🇳 🇻🇺 🇼🇫 🇼🇸 🇽🇰 🇾🇪 🇾🇹",
      "🇿🇦 🇿🇲 🇿🇼 🏴󠁧󠁢󠁥󠁮󠁧󠁿 🏴󠁧󠁢󠁳󠁣󠁴󠁿 🏴󠁧󠁢󠁷󠁬󠁳󠁿"
    ].join(" ").split(" ")
  };
  // Unicode prevede sia toni singoli, sia combinazioni con due tonalità.
  const toni = ["🏻","🏼","🏽","🏾","🏿"];
  const toniSemplici = new Set("👋 🤚 🖐️ ✋ 🖖 🫱 🫲 🫳 🫴 🫷 🫸 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 🫵 👍 👎 🫹 🫺 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🙏 ✍️ 💅 🤳 💪 🦵 🦶 👂 🦻 👃 👶 🧒 👦 👧 🧑 👱 👨 🧔 🧔‍♂️ 🧔‍♀️ 👨‍🦰 👨‍🦱 👨‍🦳 👨‍🦲 👩 👩‍🦰 🧑‍🦰 👩‍🦱 🧑‍🦱 👩‍🦳 🧑‍🦳 👩‍🦲 🧑‍🦲 👱‍♀️ 👱‍♂️ 🧓 👴 👵 🙍 🙍‍♂️ 🙍‍♀️ 🙎 🙎‍♂️ 🙎‍♀️ 🙅 🙅‍♂️ 🙅‍♀️ 🙆 🙆‍♂️ 🙆‍♀️ 💁 💁‍♂️ 💁‍♀️ 🙋 🙋‍♂️ 🙋‍♀️ 🧏 🧏‍♂️ 🧏‍♀️ 🙇 🙇‍♂️ 🙇‍♀️ 🤦 🤦‍♂️ 🤦‍♀️ 🤷 🤷‍♂️ 🤷‍♀️ 🧑‍⚕️ 👨‍⚕️ 👩‍⚕️ 🧑‍🎓 👨‍🎓 👩‍🎓 🧑‍🏫 👨‍🏫 👩‍🏫 🧑‍⚖️ 👨‍⚖️ 👩‍⚖️ 🧑‍🌾 👨‍🌾 👩‍🌾 🧑‍🍳 👨‍🍳 👩‍🍳 🧑‍🔧 👨‍🔧 👩‍🔧 🧑‍🏭 👨‍🏭 👩‍🏭 🧑‍💼 👨‍💼 👩‍💼 🧑‍🔬 👨‍🔬 👩‍🔬 🧑‍💻 👨‍💻 👩‍💻 🧑‍🎤 👨‍🎤 👩‍🎤 🧑‍🎨 👨‍🎨 👩‍🎨 🧑‍✈️ 👨‍✈️ 👩‍✈️ 🧑‍🚀 👨‍🚀 👩‍🚀 🧑‍🚒 👨‍🚒 👩‍🚒 👮 👮‍♂️ 👮‍♀️ 🕵️ 🕵️‍♂️ 🕵️‍♀️ 💂 💂‍♂️ 💂‍♀️ 🥷 👷 👷‍♂️ 👷‍♀️ 🫅 🤴 👸 👳 👳‍♂️ 👳‍♀️ 👲 🧕 🤵 🤵‍♂️ 🤵‍♀️ 👰 👰‍♂️ 👰‍♀️ 🤰 🫃 🫄 🤱 👩‍🍼 👨‍🍼 🧑‍🍼 👼 🎅 🤶 🧑‍🎄 🦸 🦸‍♂️ 🦸‍♀️ 🦹 🦹‍♂️ 🦹‍♀️ 🧙 🧙‍♂️ 🧙‍♀️ 🧚 🧚‍♂️ 🧚‍♀️ 🧛 🧛‍♂️ 🧛‍♀️ 🧜 🧜‍♂️ 🧜‍♀️ 🧝 🧝‍♂️ 🧝‍♀️ 💆 💆‍♂️ 💆‍♀️ 💇 💇‍♂️ 💇‍♀️ 🚶 🚶‍♂️ 🚶‍♀️ 🚶‍➡️ 🚶‍♀️‍➡️ 🚶‍♂️‍➡️ 🧍 🧍‍♂️ 🧍‍♀️ 🧎 🧎‍♂️ 🧎‍♀️ 🧎‍➡️ 🧎‍♀️‍➡️ 🧎‍♂️‍➡️ 🧑‍🦯 🧑‍🦯‍➡️ 👨‍🦯 👨‍🦯‍➡️ 👩‍🦯 👩‍🦯‍➡️ 🧑‍🦼 🧑‍🦼‍➡️ 👨‍🦼 👨‍🦼‍➡️ 👩‍🦼 👩‍🦼‍➡️ 🧑‍🦽 🧑‍🦽‍➡️ 👨‍🦽 👨‍🦽‍➡️ 👩‍🦽 👩‍🦽‍➡️ 🏃 🏃‍♂️ 🏃‍♀️ 🏃‍➡️ 🏃‍♀️‍➡️ 🏃‍♂️‍➡️ 🧑‍🩰 💃 🕺 🕴️ 👯 👯‍♂️ 🧖 🧖‍♂️ 🧖‍♀️ 🧗 🧗‍♂️ 🧗‍♀️ 🏇 🏂 🏌️ 🏌️‍♂️ 🏌️‍♀️ 🏄 🏄‍♂️ 🏄‍♀️ 🚣 🚣‍♂️ 🚣‍♀️ 🏊 🏊‍♂️ 🏊‍♀️ ⛹️ ⛹️‍♂️ ⛹️‍♀️ 🏋️ 🏋️‍♂️ 🏋️‍♀️ 🚴 🚴‍♂️ 🚴‍♀️ 🚵 🚵‍♂️ 🚵‍♀️ 🤸 🤸‍♂️ 🤸‍♀️ 🤼 🤼‍♂️ 🤽 🤽‍♂️ 🤽‍♀️ 🤾 🤾‍♂️ 🤾‍♀️ 🤹 🤹‍♂️ 🤹‍♀️ 🧘 🧘‍♂️ 🧘‍♀️ 🛀 🛌".split(" "));
  const coppie = {
    "🤝": ["🫱‍🫲"],
    "👯‍♀️": ["🧑‍🐰‍🧑","👨‍🐰‍👨","👩‍🐰‍👩"],
    "🤼‍♀️": ["🧑‍🫯‍🧑","👨‍🫯‍👨","👩‍🫯‍👩"],
    "🧑‍🤝‍🧑": ["🧑‍🤝‍🧑"], "👭": ["👩‍🤝‍👩"], "👫": ["👩‍🤝‍👨"], "👬": ["👨‍🤝‍👨"],
    "💏": ["🧑‍❤️‍💋‍🧑"], "👩‍❤️‍💋‍👨": ["👩‍❤️‍💋‍👨"], "👨‍❤️‍💋‍👨": ["👨‍❤️‍💋‍👨"], "👩‍❤️‍💋‍👩": ["👩‍❤️‍💋‍👩"],
    "💑": ["🧑‍❤️‍🧑"], "👩‍❤️‍👨": ["👩‍❤️‍👨"], "👨‍❤️‍👨": ["👨‍❤️‍👨"], "👩‍❤️‍👩": ["👩‍❤️‍👩"]
  };
  function haVarianti(emoji) {
    return toniSemplici.has(emoji) || Object.hasOwn(coppie, emoji);
  }
  function variantiDi(emoji) {
    if (!haVarianti(emoji)) return;
    const modelli = coppie[emoji];
    const singole = toni.map(t => emoji.replace(/^(.)(?:\ufe0f)?/u, "$1" + t));
    if (!modelli) return singole.join(" ");
    // Conserva l'ordine del catalogo, comprese le forme brevi a toni uguali.
    const formaBreve = emoji !== modelli[0];
    const perCoppia = ["👭","👫","👬"].includes(emoji);
    const lista = formaBreve && !perCoppia ? singole : [];
    for (const modello of modelli) {
      for (const primo of toni) {
        for (const secondo of toni) {
          if (formaBreve && primo === secondo) {
            if (perCoppia) lista.push(emoji + primo);
          } else lista.push(modello.replace(/^(.)/u, "$1" + primo) + secondo);
        }
      }
    }
    return lista.join(" ");
  }
  const recentissime = new Set("🫫 🫩 🫪 🫯 🫹 🫺 🫈 🫆 🫍 🫌 🪾 🫝 🫜 🛘 🛙 🪋 🪊 🪉 🪎 🪌 🪍 🪏 🫟 🇨🇶".split(" "));
  // Alcuni sistemi hanno ancora un carattere vuoto al posto delle emoji più nuove.
  const catalogo = new Map();
  // Su alcuni dispositivi la prima misura di ogni glifo richiede tempo.
  // Usiamo solo i momenti liberi e ci fermiamo poco oltre la parte visibile.
  let lavoro, contesto;
  const preparati = new WeakMap();
  function preparaGlifi(elenco, da, fino) {
    if (!window.requestIdleCallback || !elenco.length) return;
    const limite = Math.min(fino, elenco.length);
    const indice = Math.max(da, preparati.get(elenco) || 0);
    if (indice >= limite) return;
    if (lavoro?.elenco === elenco) {
      lavoro.indice = Math.max(indice, lavoro.indice);
      lavoro.limite = limite;
      return;
    }
    if (!lavoro) window.requestIdleCallback(preparaBlocco);
    lavoro = {elenco, indice, limite};
  }
  function preparaBlocco(tempo) {
    const parte = lavoro;
    lavoro = null;
    if (document.hidden || !parte) return;
    if (!contesto) {
      contesto = document.createElement("canvas").getContext("2d");
      if (!contesto) return;
      const piccolo = matchMedia("(pointer:coarse),(max-width:725px)").matches;
      contesto.font = (piccolo ? "24px" : "22px") + ' "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    }
    const termine = performance.now() + Math.min(5, tempo.timeRemaining() - 1);
    while (parte.indice < parte.limite && performance.now() < termine) {
      contesto.measureText(parte.elenco[parte.indice++]);
    }
    preparati.set(parte.elenco, parte.indice);
    if (parte.indice < parte.limite) preparaGlifi(parte.elenco, parte.indice, parte.limite);
  }

  function preparaCatalogo() {
    if (!window.requestIdleCallback || catalogo.has("Faccine")) return;
    window.requestIdleCallback(() => {
      if (!aperto) preparaGlifi(elencoGruppo("Faccine"), 0, 81);
    });
  }

  function elencoGruppo(nome) {
    if (nome === "Recenti") return gruppi.Recenti;
    if (catalogo.has(nome)) return catalogo.get(nome);
    // Un'unica lettura dei pixel per tutte le emoji recenti di questa categoria.
    const elenco = gruppi[nome];
    const nuove = elenco.filter(emoji => recentissime.has(emoji));
    const escluse = new Set();
    if (nuove.length) {
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32 * nuove.length;
      const ctx = canvas.getContext("2d", {willReadFrequently:true});
      if (ctx) {
        ctx.font = '22px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        nuove.forEach((emoji, i) => ctx.fillText(emoji, 0, 25 + i * 32));
        const dati = ctx.getImageData(0, 0, 32, canvas.height).data;
        const passo = 4 * 32 * 32;
        nuove.forEach((emoji, i) => {
          for (let p = i * passo; p < (i+1) * passo; p += 4) {
            if (dati[p+3] && (dati[p] !== dati[p+1] || dati[p+1] !== dati[p+2])) return;
          }
          escluse.add(emoji);
        });
      }
    }
    const visibili = escluse.size ? elenco.filter(e => !escluse.has(e)) : elenco;
    catalogo.set(nome, visibili);
    return visibili;
  }
  const icona = corpo => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + corpo + '</svg>';
  const faccina = icona('<circle cx="12" cy="12" r="9.5"/><path d="M8 14.2a4.6 4.6 0 0 0 8 0M9 9.5h.02m5.98 0h.02"/>');
  const invia = icona('<path d="M21 3 2.8 10.1a.6.6 0 0 0 .1 1.15L10 14l2.8 7.1a.6.6 0 0 0 1.1.1L21 3ZM10 14 21 3"/>');
  const categorie = {
    Recenti: icona('<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2.5"/>'),
    Faccine: faccina,
    Natura: icona('<path d="M4 10 3 3l6 3a13 13 0 0 1 6 0l6-3-1 7c5 14-21 14-16 0ZM8 12h.1m7.9 0h.1M11 15l1 1 1-1"/>'),
    Cibi: icona('<path d="M12 8C1 1 2 16 8 21c1.4 1 2.7-.5 4-.5s2.6 1.5 4 .5c6-5 7-20-4-13Zm0 0c0-3 1-5 5-6-1 3-2 4-5 4M9 3l3 5"/>'),
    Giochi: icona('<path d="M6 6h12c2 0 3 2 3.5 5l1 6.5a2 2 0 0 1-3.5 1L16 15H8l-3 3.5a2 2 0 0 1-3.5-1l1-6.5C3 8 4 6 6 6ZM6 10.5h4M8 8.5v4m7-1h.1m2.8-2h.1"/>'),
    Oggetti: icona('<path d="M9 16c0-3-3.5-4-3.5-8a6.5 6.5 0 1 1 13 0c0 4-3.5 5-3.5 8H9Zm0 3h6m-5 3h4"/>'),
    Viaggi: icona('<path d="m4 10 2-5h12l2 5m-16 0h16l2 3v5H2v-5l2-3Zm0 8v2m16-2v2M6 14h1m10 0h1"/>'),
    Simboli: icona('<path d="M12 21 3.7 12.5C-1 7 6.1-.2 12 6.5 17.9-.2 25 7 20.3 12.5Z"/>'),
    Bandiere: icona('<path d="M4 22V4c6-5 10 4 16-1v11c-6 5-10-4-16 1"/>')
  };
  const orologio = new Intl.DateTimeFormat("it-IT", { hour:"2-digit", minute:"2-digit" });

  // I nomi possono contenere il pulsante del profilo. Il testo arriva già codificato dalla lobby.
  function messaggio(nomeHtml, testoHtml, mio, quando = Date.now()) {
    const data = new Date(quando);
    const ora = Number.isFinite(data.getTime())
      ? '<time datetime="' + data.toISOString() + '">' + orologio.format(data) + '</time>' : '';
    return '<div class="messaggio gs-chat-riga' + (mio ? ' gs-chat-mio' : '') + '">' +
      '<div class="gs-chat-autore">' + nomeHtml + ora + '</div>' +
      '<div class="gs-chat-testo">' + testoHtml + '</div></div>';
  }

  function aggiungi(lista, html, mio) {
    const inFondo = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 48;
    lista.insertAdjacentHTML("beforeend", html);
    if (mio || inFondo) lista.scrollTop = lista.scrollHeight;
  }

  let aperto;
  function chiudiEmoji() {
    if (!aperto) return;
    aperto.pannello.hidden = true;
    aperto.toni.hidden = true;
    aperto.pulsante.setAttribute("aria-expanded", "false");
    aperto = null;
  }

  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !aperto) return;
    e.preventDefault();
    e.stopPropagation();
    const pulsante = aperto.pulsante;
    chiudiEmoji();
    pulsante.focus({preventScroll:true});
  }, true);
  function fuori(e) {
    if (aperto && !aperto.pannello.contains(e.target) && !aperto.pulsante.contains(e.target)) chiudiEmoji();
  }
  document.addEventListener("pointerdown", fuori, true);
  document.addEventListener("focusin", fuori, true);
  // Sui telefoni la tastiera può ridurre soltanto il viewport visibile.
  function adattaVista() {
    const vista = window.visualViewport;
    if (vista && vista.scale === 1) {
      const lista = document.querySelector('#popupMobile.aperto #chatMobile, #lobby[data-vista="chat"] #messages');
      const segui = lista && lista.scrollHeight - lista.scrollTop - lista.clientHeight < 48;
      document.documentElement.style.setProperty("--altezza-chat", vista.height + "px");
      document.documentElement.style.setProperty("--inizio-chat", vista.offsetTop + "px");
      if (segui) lista.scrollTop = lista.scrollHeight;
    }
    aperto?.adatta();
  }
  window.addEventListener("resize", adattaVista);
  window.visualViewport?.addEventListener("resize", adattaVista);
  window.visualViewport?.addEventListener("scroll", adattaVista);
  adattaVista();

  function collega(form, invio, errore) {
    const input = form.querySelector("input");
    const id = input.id + "-emoji";
    form.classList.add("gs-chat-editor");
    form.setAttribute("aria-label", "Invia un messaggio");
    input.autocomplete = "off";
    input.enterKeyHint = "send";
    input.maxLength = 300;
    input.placeholder = "Scrivi un messaggio…";
    input.setAttribute("aria-label", "Messaggio");
    const campo = document.createElement("div");
    campo.className = "gs-chat-campo";
    campo.innerHTML = '<button type="button" class="gs-chat-emoji" aria-label="Scegli emoji" aria-controls="' + id + '" aria-expanded="false">' + faccina + '</button>';
    campo.append(input);
    form.replaceChildren(campo);
    form.insertAdjacentHTML("beforeend",
      '<button class="gs-chat-send" type="submit">Invia' + invia + '</button>' +
      '<div class="gs-chat-picker" id="' + id + '" role="group" aria-label="Emoji" hidden>' +
        '<div class="gs-chat-scelta" role="tablist" aria-label="Categorie emoji">' +
          Object.keys(gruppi).map(nome => '<button type="button" role="tab" data-gruppo="' + nome +
          '" id="' + id + '-' + nome + '" aria-controls="' + id + '-elenco" title="' + nome +
          '" aria-label="' + nome + '">' + categorie[nome] + '</button>').join("") +
        '</div><div class="gs-chat-varianti" role="group" aria-label="Varianti" hidden></div>' +
        '<div class="gs-chat-griglia" role="tabpanel" id="' + id + '-elenco"></div></div>' +
      '<span class="gs-chat-avviso" role="status"></span>');

    const pulsante = campo.querySelector("button");
    const inviaBtn = form.querySelector(".gs-chat-send");
    const pannello = form.querySelector(".gs-chat-picker");
    const griglia = pannello.querySelector(".gs-chat-griglia");
    const toni = pannello.querySelector(".gs-chat-varianti");
    const avviso = form.querySelector(".gs-chat-avviso");
    let inInvio = false, composizione = false;
    function stato() {
      inviaBtn.disabled = inInvio || !input.value.trim();
      avviso.textContent = "";
    }
    const schede = Array.from(pannello.querySelectorAll("[data-gruppo]"));
    const celle = [];
    let attiva = "Faccine", elenco, scheda, colonne, lato, righeVisibili;
    let inizio = -1, fine = -1, selezionato;
    const vuoto = document.createElement("span");
    vuoto.className = "gs-chat-vuoto";
    vuoto.textContent = "Qui troverai le ultime emoji che hai usato.";

    function seleziona(btn) {
      if (btn === selezionato) return;
      if (selezionato) selezionato.tabIndex = -1;
      selezionato = btn;
      if (btn) btn.tabIndex = 0;
    }

    // Una riga di anticipo per lato, più quella parziale durante lo scorrimento.
    // Le celle che rimangono in vista conservano lo stesso nodo e il loro focus.
    function aggiornaRighe(scorrimento) {
      if (!elenco?.length) return;
      const riga = Math.floor(scorrimento / lato);
      const capacita = (righeVisibili + 3) * colonne;
      const da = Math.max(0, Math.min(riga - 1, Math.ceil(elenco.length / colonne) - righeVisibili - 3)) * colonne;
      const a = Math.min(elenco.length, da + capacita);
      if (da === inizio && a === fine) return;
      const corrente = Number(selezionato?.dataset.indice);
      const ricicla = !selezionato || corrente < da || corrente >= a;
      if (ricicla && selezionato === document.activeElement) scheda.focus({preventScroll:true});
      for (let i = da; i < a; i++) {
        if (i >= inizio && i < fine) continue;
        const posto = i % capacita;
        let btn = celle[posto];
        if (!btn) {
          btn = document.createElement("button");
          btn.type = "button";
          btn.tabIndex = -1;
          btn.style.gridColumn = 1 + i % colonne;
          btn.append(document.createTextNode(""));
          celle[posto] = btn;
          griglia.append(btn);
        }
        const emoji = elenco[i];
        if (btn.hidden) btn.hidden = false;
        btn.dataset.indice = i;
        btn.dataset.emoji = emoji;
        btn.firstChild.data = emoji;
        btn.style.gridRow = 1 + Math.floor(i / colonne);
        const toniDisponibili = haVarianti(emoji);
        if (btn.hasAttribute("data-varianti") !== toniDisponibili) {
          btn.toggleAttribute("data-varianti", toniDisponibili);
          if (toniDisponibili) {
            btn.title = "Tieni premuto per le varianti";
            btn.setAttribute("aria-keyshortcuts", "Shift+Enter");
          } else {
            btn.removeAttribute("title");
            btn.removeAttribute("aria-keyshortcuts");
          }
        }
      }
      if (a - da < capacita) {
        for (const btn of celle) {
          const i = Number(btn.dataset.indice);
          if (!btn.hidden && (i < da || i >= a)) btn.hidden = true;
        }
      }
      if (ricicla) seleziona(celle[Math.min(a - 1, riga * colonne) % capacita] || celle[0]);
      inizio = da;
      fine = a;
      if (attiva !== "Bandiere") preparaGlifi(elenco, a, a + capacita);
    }
    griglia.addEventListener("scroll", () => {
      clearTimeout(attesa);
      if (!pannello.hidden) aggiornaRighe(griglia.scrollTop);
    }, {passive:true});

    function misura() {
      const stile = getComputedStyle(griglia);
      const numero = Number(stile.getPropertyValue("--colonne")) || 9;
      const altezza = parseInt(stile.getPropertyValue("--lato"), 10) || 34;
      const visibili = Number(stile.getPropertyValue("--visibili")) || 6;
      if (colonne === numero && righeVisibili === visibili && lato === altezza) return;
      colonne = numero;
      lato = altezza;
      righeVisibili = visibili;
      griglia.replaceChildren();
      celle.length = 0;
      elenco = null;
      if (!pannello.hidden) gruppo(attiva);
    }

    function gruppo(nome) {
      const prossimo = elencoGruppo(nome);
      if (griglia.scrollTop) griglia.scrollTop = 0;
      if (!toni.hidden) toni.hidden = true;
      if (elenco !== prossimo) {
        attiva = nome;
        elenco = prossimo;
        inizio = fine = -1;
        for (const btn of schede) {
          const attuale = btn.dataset.gruppo === nome;
          btn.setAttribute("aria-selected", String(attuale));
          btn.tabIndex = attuale ? 0 : -1;
          if (attuale) scheda = btn;
        }
        griglia.setAttribute("aria-labelledby", scheda.id);
        griglia.style.setProperty("--righe", Math.max(1, Math.ceil(elenco.length / colonne)));
        if (!elenco.length) {
          for (const btn of celle) btn.hidden = true;
          griglia.append(vuoto);
        } else vuoto.remove();
      }
      aggiornaRighe(0);
      seleziona(elenco.length ? celle[0] : null);
    }

    function vaiA(indice) {
      if (indice < 0 || indice >= elenco.length) return;
      const y = Math.floor(indice / colonne) * lato;
      const h = griglia.clientHeight;
      const prima = griglia.scrollTop;
      const dopo = Math.max(y + lato - h, Math.min(y, prima));
      if (prima !== dopo) griglia.scrollTop = dopo;
      aggiornaRighe(dopo);
      const btn = celle[indice % ((righeVisibili + 3) * colonne)];
      seleziona(btn);
      btn.focus({preventScroll:true});
    }
    function mostraVarianti(btn) {
      const lista = variantiDi(btn.dataset.emoji);
      if (!lista) return;
      toni.innerHTML = [btn.dataset.emoji, ...lista.split(" ")].map(x =>
        '<button type="button" data-emoji="' + x + '">' + x + '</button>').join("");
      toni.hidden = false;
      toni.scrollTop = 0;
      toni.firstElementChild.focus({preventScroll:true});
    }
    let attesa, pressioneLunga = false;
    griglia.onpointerdown = e => {
      pressioneLunga = false;
      const btn = e.target.closest("[data-varianti]");
      if (e.button || !btn) return;
      attesa = setTimeout(() => {
        if (pannello.hidden || !btn.isConnected) return;
        pressioneLunga = true;
        mostraVarianti(btn);
      }, 450);
    };
    griglia.onpointercancel = griglia.onpointerup = griglia.onpointerleave = () => clearTimeout(attesa);
    griglia.oncontextmenu = e => {
      const btn = e.target.closest("[data-varianti]");
      if (!btn) return;
      e.preventDefault();
      clearTimeout(attesa);
      mostraVarianti(btn);
    };
    pannello.onkeydown = e => {
      const btn = e.target.closest("button");
      if (btn?.hasAttribute("data-varianti") && e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        return mostraVarianti(btn);
      }
      if (!btn || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)) return;
      e.preventDefault();
      const inSchede = !!btn.dataset.gruppo;
      if (inSchede && e.key === "ArrowDown") return vaiA(0);
      const inGriglia = griglia.contains(btn);
      const pulsanti = inSchede ? schede : toni.children;
      const indice = inGriglia ? Number(btn.dataset.indice) : Array.prototype.indexOf.call(pulsanti, btn);
      const passo = inGriglia ? colonne : 6;
      if (!inSchede && indice < passo && e.key === "ArrowUp") return scheda.focus();
      const destinazioni = {
        ArrowLeft: indice - 1, ArrowRight: indice + 1,
        ArrowUp: indice - passo, ArrowDown: indice + passo,
        Home: 0, End: (inGriglia ? elenco.length : pulsanti.length) - 1
      };
      if (inGriglia) return vaiA(destinazioni[e.key]);
      const nuovo = pulsanti[destinazioni[e.key]];
      if (!nuovo) return;
      if (inSchede) gruppo(nuovo.dataset.gruppo);
      else { btn.tabIndex = -1; nuovo.tabIndex = 0; }
      nuovo.focus();
    };
    function adatta() {
      if (!form.isConnected) return chiudiEmoji();
      misura();
      const bordo = form.closest(".chat-mobile-schermata, #lobby[data-vista='chat'] .gs-chat")?.querySelector(".gs-chat-lista")
        || form.closest(".centro, .gs-main, .gs-wait");
      const alto = Math.max(window.visualViewport?.offsetTop || 0, bordo?.getBoundingClientRect().top || 0);
      pannello.style.maxHeight = Math.max(100, form.getBoundingClientRect().top - alto - 12) + "px";
    }
    function limita() {
      avviso.textContent = "Massimo 300 caratteri";
      input.focus({preventScroll:true});
    }
    pulsante.onclick = () => {
      if (!pannello.hidden) { chiudiEmoji(); return; }
      chiudiEmoji();
      aperto = {pannello, pulsante, adatta, toni};
      adatta();
      pannello.hidden = false;
      gruppo(attiva);
      pulsante.setAttribute("aria-expanded","true");
      scheda.focus({preventScroll:true});
    };
    pannello.onclick = e => {
      const btn = e.target.closest("button");
      if (!btn) return;
      if (pressioneLunga && griglia.contains(btn) && e.detail) { pressioneLunga = false; return; }
      if (btn.dataset.gruppo) return gruppo(btn.dataset.gruppo);
      const emoji = btn.dataset.emoji;
      chiudiEmoji();
      if (!emoji) return;
      const a = input.selectionStart, b = input.selectionEnd;
      if (input.value.length - (b - a) + emoji.length > input.maxLength) return limita();
      input.setRangeText(emoji, a, b, "end");
      gruppi.Recenti = [emoji, ...gruppi.Recenti.filter(x => x !== emoji)].slice(0, 40);
      input.dispatchEvent(new Event("input", {bubbles:true}));
      input.focus({preventScroll:true});
    };
    input.addEventListener("input", stato);
    input.addEventListener("compositionstart", () => { composizione = true; });
    input.addEventListener("compositionend", () => { composizione = false; });
    form.onsubmit = async e => {
      e.preventDefault();
      const bozza = input.value;
      const testo = bozza.trim();
      if (!testo || inInvio || composizione) return;
      if (testo.length > input.maxLength) return limita();
      chiudiEmoji();
      inInvio = true;
      stato();
      input.focus({preventScroll:true});
      try {
        const esito = await invio(testo);
        if (esito !== false && input.value === bozza) input.value = "";
      } catch (ex) {
        errore(ex.message || "Invio non riuscito. Riprova.");
      } finally {
        inInvio = false;
        stato();
      }
    };
    stato();
    preparaCatalogo();
  }

  window.ChatLobby = { collega, messaggio, aggiungi, chiudiEmoji };
})();
