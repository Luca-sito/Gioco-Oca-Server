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
  const varianti = {
    "👋": "👋🏻 👋🏼 👋🏽 👋🏾 👋🏿",
    "🤚": "🤚🏻 🤚🏼 🤚🏽 🤚🏾 🤚🏿",
    "🖐️": "🖐🏻 🖐🏼 🖐🏽 🖐🏾 🖐🏿",
    "✋": "✋🏻 ✋🏼 ✋🏽 ✋🏾 ✋🏿",
    "🖖": "🖖🏻 🖖🏼 🖖🏽 🖖🏾 🖖🏿",
    "🫱": "🫱🏻 🫱🏼 🫱🏽 🫱🏾 🫱🏿",
    "🫲": "🫲🏻 🫲🏼 🫲🏽 🫲🏾 🫲🏿",
    "🫳": "🫳🏻 🫳🏼 🫳🏽 🫳🏾 🫳🏿",
    "🫴": "🫴🏻 🫴🏼 🫴🏽 🫴🏾 🫴🏿",
    "🫷": "🫷🏻 🫷🏼 🫷🏽 🫷🏾 🫷🏿",
    "🫸": "🫸🏻 🫸🏼 🫸🏽 🫸🏾 🫸🏿",
    "👌": "👌🏻 👌🏼 👌🏽 👌🏾 👌🏿",
    "🤌": "🤌🏻 🤌🏼 🤌🏽 🤌🏾 🤌🏿",
    "🤏": "🤏🏻 🤏🏼 🤏🏽 🤏🏾 🤏🏿",
    "✌️": "✌🏻 ✌🏼 ✌🏽 ✌🏾 ✌🏿",
    "🤞": "🤞🏻 🤞🏼 🤞🏽 🤞🏾 🤞🏿",
    "🫰": "🫰🏻 🫰🏼 🫰🏽 🫰🏾 🫰🏿",
    "🤟": "🤟🏻 🤟🏼 🤟🏽 🤟🏾 🤟🏿",
    "🤘": "🤘🏻 🤘🏼 🤘🏽 🤘🏾 🤘🏿",
    "🤙": "🤙🏻 🤙🏼 🤙🏽 🤙🏾 🤙🏿",
    "👈": "👈🏻 👈🏼 👈🏽 👈🏾 👈🏿",
    "👉": "👉🏻 👉🏼 👉🏽 👉🏾 👉🏿",
    "👆": "👆🏻 👆🏼 👆🏽 👆🏾 👆🏿",
    "🖕": "🖕🏻 🖕🏼 🖕🏽 🖕🏾 🖕🏿",
    "👇": "👇🏻 👇🏼 👇🏽 👇🏾 👇🏿",
    "☝️": "☝🏻 ☝🏼 ☝🏽 ☝🏾 ☝🏿",
    "🫵": "🫵🏻 🫵🏼 🫵🏽 🫵🏾 🫵🏿",
    "👍": "👍🏻 👍🏼 👍🏽 👍🏾 👍🏿",
    "👎": "👎🏻 👎🏼 👎🏽 👎🏾 👎🏿",
    "🫹": "🫹🏻 🫹🏼 🫹🏽 🫹🏾 🫹🏿",
    "🫺": "🫺🏻 🫺🏼 🫺🏽 🫺🏾 🫺🏿",
    "✊": "✊🏻 ✊🏼 ✊🏽 ✊🏾 ✊🏿",
    "👊": "👊🏻 👊🏼 👊🏽 👊🏾 👊🏿",
    "🤛": "🤛🏻 🤛🏼 🤛🏽 🤛🏾 🤛🏿",
    "🤜": "🤜🏻 🤜🏼 🤜🏽 🤜🏾 🤜🏿",
    "👏": "👏🏻 👏🏼 👏🏽 👏🏾 👏🏿",
    "🙌": "🙌🏻 🙌🏼 🙌🏽 🙌🏾 🙌🏿",
    "🫶": "🫶🏻 🫶🏼 🫶🏽 🫶🏾 🫶🏿",
    "👐": "👐🏻 👐🏼 👐🏽 👐🏾 👐🏿",
    "🤲": "🤲🏻 🤲🏼 🤲🏽 🤲🏾 🤲🏿",
    "🤝": "🤝🏻 🤝🏼 🤝🏽 🤝🏾 🤝🏿 🫱🏻‍🫲🏼 🫱🏻‍🫲🏽 🫱🏻‍🫲🏾 🫱🏻‍🫲🏿 🫱🏼‍🫲🏻 🫱🏼‍🫲🏽 🫱🏼‍🫲🏾 🫱🏼‍🫲🏿 🫱🏽‍🫲🏻 🫱🏽‍🫲🏼 🫱🏽‍🫲🏾 🫱🏽‍🫲🏿 🫱🏾‍🫲🏻 🫱🏾‍🫲🏼 🫱🏾‍🫲🏽 🫱🏾‍🫲🏿 🫱🏿‍🫲🏻 🫱🏿‍🫲🏼 🫱🏿‍🫲🏽 🫱🏿‍🫲🏾",
    "🙏": "🙏🏻 🙏🏼 🙏🏽 🙏🏾 🙏🏿",
    "✍️": "✍🏻 ✍🏼 ✍🏽 ✍🏾 ✍🏿",
    "💅": "💅🏻 💅🏼 💅🏽 💅🏾 💅🏿",
    "🤳": "🤳🏻 🤳🏼 🤳🏽 🤳🏾 🤳🏿",
    "💪": "💪🏻 💪🏼 💪🏽 💪🏾 💪🏿",
    "🦵": "🦵🏻 🦵🏼 🦵🏽 🦵🏾 🦵🏿",
    "🦶": "🦶🏻 🦶🏼 🦶🏽 🦶🏾 🦶🏿",
    "👂": "👂🏻 👂🏼 👂🏽 👂🏾 👂🏿",
    "🦻": "🦻🏻 🦻🏼 🦻🏽 🦻🏾 🦻🏿",
    "👃": "👃🏻 👃🏼 👃🏽 👃🏾 👃🏿",
    "👶": "👶🏻 👶🏼 👶🏽 👶🏾 👶🏿",
    "🧒": "🧒🏻 🧒🏼 🧒🏽 🧒🏾 🧒🏿",
    "👦": "👦🏻 👦🏼 👦🏽 👦🏾 👦🏿",
    "👧": "👧🏻 👧🏼 👧🏽 👧🏾 👧🏿",
    "🧑": "🧑🏻 🧑🏼 🧑🏽 🧑🏾 🧑🏿",
    "👱": "👱🏻 👱🏼 👱🏽 👱🏾 👱🏿",
    "👨": "👨🏻 👨🏼 👨🏽 👨🏾 👨🏿",
    "🧔": "🧔🏻 🧔🏼 🧔🏽 🧔🏾 🧔🏿",
    "🧔‍♂️": "🧔🏻‍♂️ 🧔🏼‍♂️ 🧔🏽‍♂️ 🧔🏾‍♂️ 🧔🏿‍♂️",
    "🧔‍♀️": "🧔🏻‍♀️ 🧔🏼‍♀️ 🧔🏽‍♀️ 🧔🏾‍♀️ 🧔🏿‍♀️",
    "👨‍🦰": "👨🏻‍🦰 👨🏼‍🦰 👨🏽‍🦰 👨🏾‍🦰 👨🏿‍🦰",
    "👨‍🦱": "👨🏻‍🦱 👨🏼‍🦱 👨🏽‍🦱 👨🏾‍🦱 👨🏿‍🦱",
    "👨‍🦳": "👨🏻‍🦳 👨🏼‍🦳 👨🏽‍🦳 👨🏾‍🦳 👨🏿‍🦳",
    "👨‍🦲": "👨🏻‍🦲 👨🏼‍🦲 👨🏽‍🦲 👨🏾‍🦲 👨🏿‍🦲",
    "👩": "👩🏻 👩🏼 👩🏽 👩🏾 👩🏿",
    "👩‍🦰": "👩🏻‍🦰 👩🏼‍🦰 👩🏽‍🦰 👩🏾‍🦰 👩🏿‍🦰",
    "🧑‍🦰": "🧑🏻‍🦰 🧑🏼‍🦰 🧑🏽‍🦰 🧑🏾‍🦰 🧑🏿‍🦰",
    "👩‍🦱": "👩🏻‍🦱 👩🏼‍🦱 👩🏽‍🦱 👩🏾‍🦱 👩🏿‍🦱",
    "🧑‍🦱": "🧑🏻‍🦱 🧑🏼‍🦱 🧑🏽‍🦱 🧑🏾‍🦱 🧑🏿‍🦱",
    "👩‍🦳": "👩🏻‍🦳 👩🏼‍🦳 👩🏽‍🦳 👩🏾‍🦳 👩🏿‍🦳",
    "🧑‍🦳": "🧑🏻‍🦳 🧑🏼‍🦳 🧑🏽‍🦳 🧑🏾‍🦳 🧑🏿‍🦳",
    "👩‍🦲": "👩🏻‍🦲 👩🏼‍🦲 👩🏽‍🦲 👩🏾‍🦲 👩🏿‍🦲",
    "🧑‍🦲": "🧑🏻‍🦲 🧑🏼‍🦲 🧑🏽‍🦲 🧑🏾‍🦲 🧑🏿‍🦲",
    "👱‍♀️": "👱🏻‍♀️ 👱🏼‍♀️ 👱🏽‍♀️ 👱🏾‍♀️ 👱🏿‍♀️",
    "👱‍♂️": "👱🏻‍♂️ 👱🏼‍♂️ 👱🏽‍♂️ 👱🏾‍♂️ 👱🏿‍♂️",
    "🧓": "🧓🏻 🧓🏼 🧓🏽 🧓🏾 🧓🏿",
    "👴": "👴🏻 👴🏼 👴🏽 👴🏾 👴🏿",
    "👵": "👵🏻 👵🏼 👵🏽 👵🏾 👵🏿",
    "🙍": "🙍🏻 🙍🏼 🙍🏽 🙍🏾 🙍🏿",
    "🙍‍♂️": "🙍🏻‍♂️ 🙍🏼‍♂️ 🙍🏽‍♂️ 🙍🏾‍♂️ 🙍🏿‍♂️",
    "🙍‍♀️": "🙍🏻‍♀️ 🙍🏼‍♀️ 🙍🏽‍♀️ 🙍🏾‍♀️ 🙍🏿‍♀️",
    "🙎": "🙎🏻 🙎🏼 🙎🏽 🙎🏾 🙎🏿",
    "🙎‍♂️": "🙎🏻‍♂️ 🙎🏼‍♂️ 🙎🏽‍♂️ 🙎🏾‍♂️ 🙎🏿‍♂️",
    "🙎‍♀️": "🙎🏻‍♀️ 🙎🏼‍♀️ 🙎🏽‍♀️ 🙎🏾‍♀️ 🙎🏿‍♀️",
    "🙅": "🙅🏻 🙅🏼 🙅🏽 🙅🏾 🙅🏿",
    "🙅‍♂️": "🙅🏻‍♂️ 🙅🏼‍♂️ 🙅🏽‍♂️ 🙅🏾‍♂️ 🙅🏿‍♂️",
    "🙅‍♀️": "🙅🏻‍♀️ 🙅🏼‍♀️ 🙅🏽‍♀️ 🙅🏾‍♀️ 🙅🏿‍♀️",
    "🙆": "🙆🏻 🙆🏼 🙆🏽 🙆🏾 🙆🏿",
    "🙆‍♂️": "🙆🏻‍♂️ 🙆🏼‍♂️ 🙆🏽‍♂️ 🙆🏾‍♂️ 🙆🏿‍♂️",
    "🙆‍♀️": "🙆🏻‍♀️ 🙆🏼‍♀️ 🙆🏽‍♀️ 🙆🏾‍♀️ 🙆🏿‍♀️",
    "💁": "💁🏻 💁🏼 💁🏽 💁🏾 💁🏿",
    "💁‍♂️": "💁🏻‍♂️ 💁🏼‍♂️ 💁🏽‍♂️ 💁🏾‍♂️ 💁🏿‍♂️",
    "💁‍♀️": "💁🏻‍♀️ 💁🏼‍♀️ 💁🏽‍♀️ 💁🏾‍♀️ 💁🏿‍♀️",
    "🙋": "🙋🏻 🙋🏼 🙋🏽 🙋🏾 🙋🏿",
    "🙋‍♂️": "🙋🏻‍♂️ 🙋🏼‍♂️ 🙋🏽‍♂️ 🙋🏾‍♂️ 🙋🏿‍♂️",
    "🙋‍♀️": "🙋🏻‍♀️ 🙋🏼‍♀️ 🙋🏽‍♀️ 🙋🏾‍♀️ 🙋🏿‍♀️",
    "🧏": "🧏🏻 🧏🏼 🧏🏽 🧏🏾 🧏🏿",
    "🧏‍♂️": "🧏🏻‍♂️ 🧏🏼‍♂️ 🧏🏽‍♂️ 🧏🏾‍♂️ 🧏🏿‍♂️",
    "🧏‍♀️": "🧏🏻‍♀️ 🧏🏼‍♀️ 🧏🏽‍♀️ 🧏🏾‍♀️ 🧏🏿‍♀️",
    "🙇": "🙇🏻 🙇🏼 🙇🏽 🙇🏾 🙇🏿",
    "🙇‍♂️": "🙇🏻‍♂️ 🙇🏼‍♂️ 🙇🏽‍♂️ 🙇🏾‍♂️ 🙇🏿‍♂️",
    "🙇‍♀️": "🙇🏻‍♀️ 🙇🏼‍♀️ 🙇🏽‍♀️ 🙇🏾‍♀️ 🙇🏿‍♀️",
    "🤦": "🤦🏻 🤦🏼 🤦🏽 🤦🏾 🤦🏿",
    "🤦‍♂️": "🤦🏻‍♂️ 🤦🏼‍♂️ 🤦🏽‍♂️ 🤦🏾‍♂️ 🤦🏿‍♂️",
    "🤦‍♀️": "🤦🏻‍♀️ 🤦🏼‍♀️ 🤦🏽‍♀️ 🤦🏾‍♀️ 🤦🏿‍♀️",
    "🤷": "🤷🏻 🤷🏼 🤷🏽 🤷🏾 🤷🏿",
    "🤷‍♂️": "🤷🏻‍♂️ 🤷🏼‍♂️ 🤷🏽‍♂️ 🤷🏾‍♂️ 🤷🏿‍♂️",
    "🤷‍♀️": "🤷🏻‍♀️ 🤷🏼‍♀️ 🤷🏽‍♀️ 🤷🏾‍♀️ 🤷🏿‍♀️",
    "🧑‍⚕️": "🧑🏻‍⚕️ 🧑🏼‍⚕️ 🧑🏽‍⚕️ 🧑🏾‍⚕️ 🧑🏿‍⚕️",
    "👨‍⚕️": "👨🏻‍⚕️ 👨🏼‍⚕️ 👨🏽‍⚕️ 👨🏾‍⚕️ 👨🏿‍⚕️",
    "👩‍⚕️": "👩🏻‍⚕️ 👩🏼‍⚕️ 👩🏽‍⚕️ 👩🏾‍⚕️ 👩🏿‍⚕️",
    "🧑‍🎓": "🧑🏻‍🎓 🧑🏼‍🎓 🧑🏽‍🎓 🧑🏾‍🎓 🧑🏿‍🎓",
    "👨‍🎓": "👨🏻‍🎓 👨🏼‍🎓 👨🏽‍🎓 👨🏾‍🎓 👨🏿‍🎓",
    "👩‍🎓": "👩🏻‍🎓 👩🏼‍🎓 👩🏽‍🎓 👩🏾‍🎓 👩🏿‍🎓",
    "🧑‍🏫": "🧑🏻‍🏫 🧑🏼‍🏫 🧑🏽‍🏫 🧑🏾‍🏫 🧑🏿‍🏫",
    "👨‍🏫": "👨🏻‍🏫 👨🏼‍🏫 👨🏽‍🏫 👨🏾‍🏫 👨🏿‍🏫",
    "👩‍🏫": "👩🏻‍🏫 👩🏼‍🏫 👩🏽‍🏫 👩🏾‍🏫 👩🏿‍🏫",
    "🧑‍⚖️": "🧑🏻‍⚖️ 🧑🏼‍⚖️ 🧑🏽‍⚖️ 🧑🏾‍⚖️ 🧑🏿‍⚖️",
    "👨‍⚖️": "👨🏻‍⚖️ 👨🏼‍⚖️ 👨🏽‍⚖️ 👨🏾‍⚖️ 👨🏿‍⚖️",
    "👩‍⚖️": "👩🏻‍⚖️ 👩🏼‍⚖️ 👩🏽‍⚖️ 👩🏾‍⚖️ 👩🏿‍⚖️",
    "🧑‍🌾": "🧑🏻‍🌾 🧑🏼‍🌾 🧑🏽‍🌾 🧑🏾‍🌾 🧑🏿‍🌾",
    "👨‍🌾": "👨🏻‍🌾 👨🏼‍🌾 👨🏽‍🌾 👨🏾‍🌾 👨🏿‍🌾",
    "👩‍🌾": "👩🏻‍🌾 👩🏼‍🌾 👩🏽‍🌾 👩🏾‍🌾 👩🏿‍🌾",
    "🧑‍🍳": "🧑🏻‍🍳 🧑🏼‍🍳 🧑🏽‍🍳 🧑🏾‍🍳 🧑🏿‍🍳",
    "👨‍🍳": "👨🏻‍🍳 👨🏼‍🍳 👨🏽‍🍳 👨🏾‍🍳 👨🏿‍🍳",
    "👩‍🍳": "👩🏻‍🍳 👩🏼‍🍳 👩🏽‍🍳 👩🏾‍🍳 👩🏿‍🍳",
    "🧑‍🔧": "🧑🏻‍🔧 🧑🏼‍🔧 🧑🏽‍🔧 🧑🏾‍🔧 🧑🏿‍🔧",
    "👨‍🔧": "👨🏻‍🔧 👨🏼‍🔧 👨🏽‍🔧 👨🏾‍🔧 👨🏿‍🔧",
    "👩‍🔧": "👩🏻‍🔧 👩🏼‍🔧 👩🏽‍🔧 👩🏾‍🔧 👩🏿‍🔧",
    "🧑‍🏭": "🧑🏻‍🏭 🧑🏼‍🏭 🧑🏽‍🏭 🧑🏾‍🏭 🧑🏿‍🏭",
    "👨‍🏭": "👨🏻‍🏭 👨🏼‍🏭 👨🏽‍🏭 👨🏾‍🏭 👨🏿‍🏭",
    "👩‍🏭": "👩🏻‍🏭 👩🏼‍🏭 👩🏽‍🏭 👩🏾‍🏭 👩🏿‍🏭",
    "🧑‍💼": "🧑🏻‍💼 🧑🏼‍💼 🧑🏽‍💼 🧑🏾‍💼 🧑🏿‍💼",
    "👨‍💼": "👨🏻‍💼 👨🏼‍💼 👨🏽‍💼 👨🏾‍💼 👨🏿‍💼",
    "👩‍💼": "👩🏻‍💼 👩🏼‍💼 👩🏽‍💼 👩🏾‍💼 👩🏿‍💼",
    "🧑‍🔬": "🧑🏻‍🔬 🧑🏼‍🔬 🧑🏽‍🔬 🧑🏾‍🔬 🧑🏿‍🔬",
    "👨‍🔬": "👨🏻‍🔬 👨🏼‍🔬 👨🏽‍🔬 👨🏾‍🔬 👨🏿‍🔬",
    "👩‍🔬": "👩🏻‍🔬 👩🏼‍🔬 👩🏽‍🔬 👩🏾‍🔬 👩🏿‍🔬",
    "🧑‍💻": "🧑🏻‍💻 🧑🏼‍💻 🧑🏽‍💻 🧑🏾‍💻 🧑🏿‍💻",
    "👨‍💻": "👨🏻‍💻 👨🏼‍💻 👨🏽‍💻 👨🏾‍💻 👨🏿‍💻",
    "👩‍💻": "👩🏻‍💻 👩🏼‍💻 👩🏽‍💻 👩🏾‍💻 👩🏿‍💻",
    "🧑‍🎤": "🧑🏻‍🎤 🧑🏼‍🎤 🧑🏽‍🎤 🧑🏾‍🎤 🧑🏿‍🎤",
    "👨‍🎤": "👨🏻‍🎤 👨🏼‍🎤 👨🏽‍🎤 👨🏾‍🎤 👨🏿‍🎤",
    "👩‍🎤": "👩🏻‍🎤 👩🏼‍🎤 👩🏽‍🎤 👩🏾‍🎤 👩🏿‍🎤",
    "🧑‍🎨": "🧑🏻‍🎨 🧑🏼‍🎨 🧑🏽‍🎨 🧑🏾‍🎨 🧑🏿‍🎨",
    "👨‍🎨": "👨🏻‍🎨 👨🏼‍🎨 👨🏽‍🎨 👨🏾‍🎨 👨🏿‍🎨",
    "👩‍🎨": "👩🏻‍🎨 👩🏼‍🎨 👩🏽‍🎨 👩🏾‍🎨 👩🏿‍🎨",
    "🧑‍✈️": "🧑🏻‍✈️ 🧑🏼‍✈️ 🧑🏽‍✈️ 🧑🏾‍✈️ 🧑🏿‍✈️",
    "👨‍✈️": "👨🏻‍✈️ 👨🏼‍✈️ 👨🏽‍✈️ 👨🏾‍✈️ 👨🏿‍✈️",
    "👩‍✈️": "👩🏻‍✈️ 👩🏼‍✈️ 👩🏽‍✈️ 👩🏾‍✈️ 👩🏿‍✈️",
    "🧑‍🚀": "🧑🏻‍🚀 🧑🏼‍🚀 🧑🏽‍🚀 🧑🏾‍🚀 🧑🏿‍🚀",
    "👨‍🚀": "👨🏻‍🚀 👨🏼‍🚀 👨🏽‍🚀 👨🏾‍🚀 👨🏿‍🚀",
    "👩‍🚀": "👩🏻‍🚀 👩🏼‍🚀 👩🏽‍🚀 👩🏾‍🚀 👩🏿‍🚀",
    "🧑‍🚒": "🧑🏻‍🚒 🧑🏼‍🚒 🧑🏽‍🚒 🧑🏾‍🚒 🧑🏿‍🚒",
    "👨‍🚒": "👨🏻‍🚒 👨🏼‍🚒 👨🏽‍🚒 👨🏾‍🚒 👨🏿‍🚒",
    "👩‍🚒": "👩🏻‍🚒 👩🏼‍🚒 👩🏽‍🚒 👩🏾‍🚒 👩🏿‍🚒",
    "👮": "👮🏻 👮🏼 👮🏽 👮🏾 👮🏿",
    "👮‍♂️": "👮🏻‍♂️ 👮🏼‍♂️ 👮🏽‍♂️ 👮🏾‍♂️ 👮🏿‍♂️",
    "👮‍♀️": "👮🏻‍♀️ 👮🏼‍♀️ 👮🏽‍♀️ 👮🏾‍♀️ 👮🏿‍♀️",
    "🕵️": "🕵🏻 🕵🏼 🕵🏽 🕵🏾 🕵🏿",
    "🕵️‍♂️": "🕵🏻‍♂️ 🕵🏼‍♂️ 🕵🏽‍♂️ 🕵🏾‍♂️ 🕵🏿‍♂️",
    "🕵️‍♀️": "🕵🏻‍♀️ 🕵🏼‍♀️ 🕵🏽‍♀️ 🕵🏾‍♀️ 🕵🏿‍♀️",
    "💂": "💂🏻 💂🏼 💂🏽 💂🏾 💂🏿",
    "💂‍♂️": "💂🏻‍♂️ 💂🏼‍♂️ 💂🏽‍♂️ 💂🏾‍♂️ 💂🏿‍♂️",
    "💂‍♀️": "💂🏻‍♀️ 💂🏼‍♀️ 💂🏽‍♀️ 💂🏾‍♀️ 💂🏿‍♀️",
    "🥷": "🥷🏻 🥷🏼 🥷🏽 🥷🏾 🥷🏿",
    "👷": "👷🏻 👷🏼 👷🏽 👷🏾 👷🏿",
    "👷‍♂️": "👷🏻‍♂️ 👷🏼‍♂️ 👷🏽‍♂️ 👷🏾‍♂️ 👷🏿‍♂️",
    "👷‍♀️": "👷🏻‍♀️ 👷🏼‍♀️ 👷🏽‍♀️ 👷🏾‍♀️ 👷🏿‍♀️",
    "🫅": "🫅🏻 🫅🏼 🫅🏽 🫅🏾 🫅🏿",
    "🤴": "🤴🏻 🤴🏼 🤴🏽 🤴🏾 🤴🏿",
    "👸": "👸🏻 👸🏼 👸🏽 👸🏾 👸🏿",
    "👳": "👳🏻 👳🏼 👳🏽 👳🏾 👳🏿",
    "👳‍♂️": "👳🏻‍♂️ 👳🏼‍♂️ 👳🏽‍♂️ 👳🏾‍♂️ 👳🏿‍♂️",
    "👳‍♀️": "👳🏻‍♀️ 👳🏼‍♀️ 👳🏽‍♀️ 👳🏾‍♀️ 👳🏿‍♀️",
    "👲": "👲🏻 👲🏼 👲🏽 👲🏾 👲🏿",
    "🧕": "🧕🏻 🧕🏼 🧕🏽 🧕🏾 🧕🏿",
    "🤵": "🤵🏻 🤵🏼 🤵🏽 🤵🏾 🤵🏿",
    "🤵‍♂️": "🤵🏻‍♂️ 🤵🏼‍♂️ 🤵🏽‍♂️ 🤵🏾‍♂️ 🤵🏿‍♂️",
    "🤵‍♀️": "🤵🏻‍♀️ 🤵🏼‍♀️ 🤵🏽‍♀️ 🤵🏾‍♀️ 🤵🏿‍♀️",
    "👰": "👰🏻 👰🏼 👰🏽 👰🏾 👰🏿",
    "👰‍♂️": "👰🏻‍♂️ 👰🏼‍♂️ 👰🏽‍♂️ 👰🏾‍♂️ 👰🏿‍♂️",
    "👰‍♀️": "👰🏻‍♀️ 👰🏼‍♀️ 👰🏽‍♀️ 👰🏾‍♀️ 👰🏿‍♀️",
    "🤰": "🤰🏻 🤰🏼 🤰🏽 🤰🏾 🤰🏿",
    "🫃": "🫃🏻 🫃🏼 🫃🏽 🫃🏾 🫃🏿",
    "🫄": "🫄🏻 🫄🏼 🫄🏽 🫄🏾 🫄🏿",
    "🤱": "🤱🏻 🤱🏼 🤱🏽 🤱🏾 🤱🏿",
    "👩‍🍼": "👩🏻‍🍼 👩🏼‍🍼 👩🏽‍🍼 👩🏾‍🍼 👩🏿‍🍼",
    "👨‍🍼": "👨🏻‍🍼 👨🏼‍🍼 👨🏽‍🍼 👨🏾‍🍼 👨🏿‍🍼",
    "🧑‍🍼": "🧑🏻‍🍼 🧑🏼‍🍼 🧑🏽‍🍼 🧑🏾‍🍼 🧑🏿‍🍼",
    "👼": "👼🏻 👼🏼 👼🏽 👼🏾 👼🏿",
    "🎅": "🎅🏻 🎅🏼 🎅🏽 🎅🏾 🎅🏿",
    "🤶": "🤶🏻 🤶🏼 🤶🏽 🤶🏾 🤶🏿",
    "🧑‍🎄": "🧑🏻‍🎄 🧑🏼‍🎄 🧑🏽‍🎄 🧑🏾‍🎄 🧑🏿‍🎄",
    "🦸": "🦸🏻 🦸🏼 🦸🏽 🦸🏾 🦸🏿",
    "🦸‍♂️": "🦸🏻‍♂️ 🦸🏼‍♂️ 🦸🏽‍♂️ 🦸🏾‍♂️ 🦸🏿‍♂️",
    "🦸‍♀️": "🦸🏻‍♀️ 🦸🏼‍♀️ 🦸🏽‍♀️ 🦸🏾‍♀️ 🦸🏿‍♀️",
    "🦹": "🦹🏻 🦹🏼 🦹🏽 🦹🏾 🦹🏿",
    "🦹‍♂️": "🦹🏻‍♂️ 🦹🏼‍♂️ 🦹🏽‍♂️ 🦹🏾‍♂️ 🦹🏿‍♂️",
    "🦹‍♀️": "🦹🏻‍♀️ 🦹🏼‍♀️ 🦹🏽‍♀️ 🦹🏾‍♀️ 🦹🏿‍♀️",
    "🧙": "🧙🏻 🧙🏼 🧙🏽 🧙🏾 🧙🏿",
    "🧙‍♂️": "🧙🏻‍♂️ 🧙🏼‍♂️ 🧙🏽‍♂️ 🧙🏾‍♂️ 🧙🏿‍♂️",
    "🧙‍♀️": "🧙🏻‍♀️ 🧙🏼‍♀️ 🧙🏽‍♀️ 🧙🏾‍♀️ 🧙🏿‍♀️",
    "🧚": "🧚🏻 🧚🏼 🧚🏽 🧚🏾 🧚🏿",
    "🧚‍♂️": "🧚🏻‍♂️ 🧚🏼‍♂️ 🧚🏽‍♂️ 🧚🏾‍♂️ 🧚🏿‍♂️",
    "🧚‍♀️": "🧚🏻‍♀️ 🧚🏼‍♀️ 🧚🏽‍♀️ 🧚🏾‍♀️ 🧚🏿‍♀️",
    "🧛": "🧛🏻 🧛🏼 🧛🏽 🧛🏾 🧛🏿",
    "🧛‍♂️": "🧛🏻‍♂️ 🧛🏼‍♂️ 🧛🏽‍♂️ 🧛🏾‍♂️ 🧛🏿‍♂️",
    "🧛‍♀️": "🧛🏻‍♀️ 🧛🏼‍♀️ 🧛🏽‍♀️ 🧛🏾‍♀️ 🧛🏿‍♀️",
    "🧜": "🧜🏻 🧜🏼 🧜🏽 🧜🏾 🧜🏿",
    "🧜‍♂️": "🧜🏻‍♂️ 🧜🏼‍♂️ 🧜🏽‍♂️ 🧜🏾‍♂️ 🧜🏿‍♂️",
    "🧜‍♀️": "🧜🏻‍♀️ 🧜🏼‍♀️ 🧜🏽‍♀️ 🧜🏾‍♀️ 🧜🏿‍♀️",
    "🧝": "🧝🏻 🧝🏼 🧝🏽 🧝🏾 🧝🏿",
    "🧝‍♂️": "🧝🏻‍♂️ 🧝🏼‍♂️ 🧝🏽‍♂️ 🧝🏾‍♂️ 🧝🏿‍♂️",
    "🧝‍♀️": "🧝🏻‍♀️ 🧝🏼‍♀️ 🧝🏽‍♀️ 🧝🏾‍♀️ 🧝🏿‍♀️",
    "💆": "💆🏻 💆🏼 💆🏽 💆🏾 💆🏿",
    "💆‍♂️": "💆🏻‍♂️ 💆🏼‍♂️ 💆🏽‍♂️ 💆🏾‍♂️ 💆🏿‍♂️",
    "💆‍♀️": "💆🏻‍♀️ 💆🏼‍♀️ 💆🏽‍♀️ 💆🏾‍♀️ 💆🏿‍♀️",
    "💇": "💇🏻 💇🏼 💇🏽 💇🏾 💇🏿",
    "💇‍♂️": "💇🏻‍♂️ 💇🏼‍♂️ 💇🏽‍♂️ 💇🏾‍♂️ 💇🏿‍♂️",
    "💇‍♀️": "💇🏻‍♀️ 💇🏼‍♀️ 💇🏽‍♀️ 💇🏾‍♀️ 💇🏿‍♀️",
    "🚶": "🚶🏻 🚶🏼 🚶🏽 🚶🏾 🚶🏿",
    "🚶‍♂️": "🚶🏻‍♂️ 🚶🏼‍♂️ 🚶🏽‍♂️ 🚶🏾‍♂️ 🚶🏿‍♂️",
    "🚶‍♀️": "🚶🏻‍♀️ 🚶🏼‍♀️ 🚶🏽‍♀️ 🚶🏾‍♀️ 🚶🏿‍♀️",
    "🚶‍➡️": "🚶🏻‍➡️ 🚶🏼‍➡️ 🚶🏽‍➡️ 🚶🏾‍➡️ 🚶🏿‍➡️",
    "🚶‍♀️‍➡️": "🚶🏻‍♀️‍➡️ 🚶🏼‍♀️‍➡️ 🚶🏽‍♀️‍➡️ 🚶🏾‍♀️‍➡️ 🚶🏿‍♀️‍➡️",
    "🚶‍♂️‍➡️": "🚶🏻‍♂️‍➡️ 🚶🏼‍♂️‍➡️ 🚶🏽‍♂️‍➡️ 🚶🏾‍♂️‍➡️ 🚶🏿‍♂️‍➡️",
    "🧍": "🧍🏻 🧍🏼 🧍🏽 🧍🏾 🧍🏿",
    "🧍‍♂️": "🧍🏻‍♂️ 🧍🏼‍♂️ 🧍🏽‍♂️ 🧍🏾‍♂️ 🧍🏿‍♂️",
    "🧍‍♀️": "🧍🏻‍♀️ 🧍🏼‍♀️ 🧍🏽‍♀️ 🧍🏾‍♀️ 🧍🏿‍♀️",
    "🧎": "🧎🏻 🧎🏼 🧎🏽 🧎🏾 🧎🏿",
    "🧎‍♂️": "🧎🏻‍♂️ 🧎🏼‍♂️ 🧎🏽‍♂️ 🧎🏾‍♂️ 🧎🏿‍♂️",
    "🧎‍♀️": "🧎🏻‍♀️ 🧎🏼‍♀️ 🧎🏽‍♀️ 🧎🏾‍♀️ 🧎🏿‍♀️",
    "🧎‍➡️": "🧎🏻‍➡️ 🧎🏼‍➡️ 🧎🏽‍➡️ 🧎🏾‍➡️ 🧎🏿‍➡️",
    "🧎‍♀️‍➡️": "🧎🏻‍♀️‍➡️ 🧎🏼‍♀️‍➡️ 🧎🏽‍♀️‍➡️ 🧎🏾‍♀️‍➡️ 🧎🏿‍♀️‍➡️",
    "🧎‍♂️‍➡️": "🧎🏻‍♂️‍➡️ 🧎🏼‍♂️‍➡️ 🧎🏽‍♂️‍➡️ 🧎🏾‍♂️‍➡️ 🧎🏿‍♂️‍➡️",
    "🧑‍🦯": "🧑🏻‍🦯 🧑🏼‍🦯 🧑🏽‍🦯 🧑🏾‍🦯 🧑🏿‍🦯",
    "🧑‍🦯‍➡️": "🧑🏻‍🦯‍➡️ 🧑🏼‍🦯‍➡️ 🧑🏽‍🦯‍➡️ 🧑🏾‍🦯‍➡️ 🧑🏿‍🦯‍➡️",
    "👨‍🦯": "👨🏻‍🦯 👨🏼‍🦯 👨🏽‍🦯 👨🏾‍🦯 👨🏿‍🦯",
    "👨‍🦯‍➡️": "👨🏻‍🦯‍➡️ 👨🏼‍🦯‍➡️ 👨🏽‍🦯‍➡️ 👨🏾‍🦯‍➡️ 👨🏿‍🦯‍➡️",
    "👩‍🦯": "👩🏻‍🦯 👩🏼‍🦯 👩🏽‍🦯 👩🏾‍🦯 👩🏿‍🦯",
    "👩‍🦯‍➡️": "👩🏻‍🦯‍➡️ 👩🏼‍🦯‍➡️ 👩🏽‍🦯‍➡️ 👩🏾‍🦯‍➡️ 👩🏿‍🦯‍➡️",
    "🧑‍🦼": "🧑🏻‍🦼 🧑🏼‍🦼 🧑🏽‍🦼 🧑🏾‍🦼 🧑🏿‍🦼",
    "🧑‍🦼‍➡️": "🧑🏻‍🦼‍➡️ 🧑🏼‍🦼‍➡️ 🧑🏽‍🦼‍➡️ 🧑🏾‍🦼‍➡️ 🧑🏿‍🦼‍➡️",
    "👨‍🦼": "👨🏻‍🦼 👨🏼‍🦼 👨🏽‍🦼 👨🏾‍🦼 👨🏿‍🦼",
    "👨‍🦼‍➡️": "👨🏻‍🦼‍➡️ 👨🏼‍🦼‍➡️ 👨🏽‍🦼‍➡️ 👨🏾‍🦼‍➡️ 👨🏿‍🦼‍➡️",
    "👩‍🦼": "👩🏻‍🦼 👩🏼‍🦼 👩🏽‍🦼 👩🏾‍🦼 👩🏿‍🦼",
    "👩‍🦼‍➡️": "👩🏻‍🦼‍➡️ 👩🏼‍🦼‍➡️ 👩🏽‍🦼‍➡️ 👩🏾‍🦼‍➡️ 👩🏿‍🦼‍➡️",
    "🧑‍🦽": "🧑🏻‍🦽 🧑🏼‍🦽 🧑🏽‍🦽 🧑🏾‍🦽 🧑🏿‍🦽",
    "🧑‍🦽‍➡️": "🧑🏻‍🦽‍➡️ 🧑🏼‍🦽‍➡️ 🧑🏽‍🦽‍➡️ 🧑🏾‍🦽‍➡️ 🧑🏿‍🦽‍➡️",
    "👨‍🦽": "👨🏻‍🦽 👨🏼‍🦽 👨🏽‍🦽 👨🏾‍🦽 👨🏿‍🦽",
    "👨‍🦽‍➡️": "👨🏻‍🦽‍➡️ 👨🏼‍🦽‍➡️ 👨🏽‍🦽‍➡️ 👨🏾‍🦽‍➡️ 👨🏿‍🦽‍➡️",
    "👩‍🦽": "👩🏻‍🦽 👩🏼‍🦽 👩🏽‍🦽 👩🏾‍🦽 👩🏿‍🦽",
    "👩‍🦽‍➡️": "👩🏻‍🦽‍➡️ 👩🏼‍🦽‍➡️ 👩🏽‍🦽‍➡️ 👩🏾‍🦽‍➡️ 👩🏿‍🦽‍➡️",
    "🏃": "🏃🏻 🏃🏼 🏃🏽 🏃🏾 🏃🏿",
    "🏃‍♂️": "🏃🏻‍♂️ 🏃🏼‍♂️ 🏃🏽‍♂️ 🏃🏾‍♂️ 🏃🏿‍♂️",
    "🏃‍♀️": "🏃🏻‍♀️ 🏃🏼‍♀️ 🏃🏽‍♀️ 🏃🏾‍♀️ 🏃🏿‍♀️",
    "🏃‍➡️": "🏃🏻‍➡️ 🏃🏼‍➡️ 🏃🏽‍➡️ 🏃🏾‍➡️ 🏃🏿‍➡️",
    "🏃‍♀️‍➡️": "🏃🏻‍♀️‍➡️ 🏃🏼‍♀️‍➡️ 🏃🏽‍♀️‍➡️ 🏃🏾‍♀️‍➡️ 🏃🏿‍♀️‍➡️",
    "🏃‍♂️‍➡️": "🏃🏻‍♂️‍➡️ 🏃🏼‍♂️‍➡️ 🏃🏽‍♂️‍➡️ 🏃🏾‍♂️‍➡️ 🏃🏿‍♂️‍➡️",
    "🧑‍🩰": "🧑🏻‍🩰 🧑🏼‍🩰 🧑🏽‍🩰 🧑🏾‍🩰 🧑🏿‍🩰",
    "💃": "💃🏻 💃🏼 💃🏽 💃🏾 💃🏿",
    "🕺": "🕺🏻 🕺🏼 🕺🏽 🕺🏾 🕺🏿",
    "🕴️": "🕴🏻 🕴🏼 🕴🏽 🕴🏾 🕴🏿",
    "👯": "👯🏻 👯🏼 👯🏽 👯🏾 👯🏿",
    "👯‍♂️": "👯🏻‍♂️ 👯🏼‍♂️ 👯🏽‍♂️ 👯🏾‍♂️ 👯🏿‍♂️",
    "👯‍♀️": "👯🏻‍♀️ 👯🏼‍♀️ 👯🏽‍♀️ 👯🏾‍♀️ 👯🏿‍♀️ 🧑🏻‍🐰‍🧑🏼 🧑🏻‍🐰‍🧑🏽 🧑🏻‍🐰‍🧑🏾 🧑🏻‍🐰‍🧑🏿 🧑🏼‍🐰‍🧑🏻 🧑🏼‍🐰‍🧑🏽 🧑🏼‍🐰‍🧑🏾 🧑🏼‍🐰‍🧑🏿 🧑🏽‍🐰‍🧑🏻 🧑🏽‍🐰‍🧑🏼 🧑🏽‍🐰‍🧑🏾 🧑🏽‍🐰‍🧑🏿 🧑🏾‍🐰‍🧑🏻 🧑🏾‍🐰‍🧑🏼 🧑🏾‍🐰‍🧑🏽 🧑🏾‍🐰‍🧑🏿 🧑🏿‍🐰‍🧑🏻 🧑🏿‍🐰‍🧑🏼 🧑🏿‍🐰‍🧑🏽 🧑🏿‍🐰‍🧑🏾 👨🏻‍🐰‍👨🏼 👨🏻‍🐰‍👨🏽 👨🏻‍🐰‍👨🏾 👨🏻‍🐰‍👨🏿 👨🏼‍🐰‍👨🏻 👨🏼‍🐰‍👨🏽 👨🏼‍🐰‍👨🏾 👨🏼‍🐰‍👨🏿 👨🏽‍🐰‍👨🏻 👨🏽‍🐰‍👨🏼 👨🏽‍🐰‍👨🏾 👨🏽‍🐰‍👨🏿 👨🏾‍🐰‍👨🏻 👨🏾‍🐰‍👨🏼 👨🏾‍🐰‍👨🏽 👨🏾‍🐰‍👨🏿 👨🏿‍🐰‍👨🏻 👨🏿‍🐰‍👨🏼 👨🏿‍🐰‍👨🏽 👨🏿‍🐰‍👨🏾 👩🏻‍🐰‍👩🏼 👩🏻‍🐰‍👩🏽 👩🏻‍🐰‍👩🏾 👩🏻‍🐰‍👩🏿 👩🏼‍🐰‍👩🏻 👩🏼‍🐰‍👩🏽 👩🏼‍🐰‍👩🏾 👩🏼‍🐰‍👩🏿 👩🏽‍🐰‍👩🏻 👩🏽‍🐰‍👩🏼 👩🏽‍🐰‍👩🏾 👩🏽‍🐰‍👩🏿 👩🏾‍🐰‍👩🏻 👩🏾‍🐰‍👩🏼 👩🏾‍🐰‍👩🏽 👩🏾‍🐰‍👩🏿 👩🏿‍🐰‍👩🏻 👩🏿‍🐰‍👩🏼 👩🏿‍🐰‍👩🏽 👩🏿‍🐰‍👩🏾",
    "🧖": "🧖🏻 🧖🏼 🧖🏽 🧖🏾 🧖🏿",
    "🧖‍♂️": "🧖🏻‍♂️ 🧖🏼‍♂️ 🧖🏽‍♂️ 🧖🏾‍♂️ 🧖🏿‍♂️",
    "🧖‍♀️": "🧖🏻‍♀️ 🧖🏼‍♀️ 🧖🏽‍♀️ 🧖🏾‍♀️ 🧖🏿‍♀️",
    "🧗": "🧗🏻 🧗🏼 🧗🏽 🧗🏾 🧗🏿",
    "🧗‍♂️": "🧗🏻‍♂️ 🧗🏼‍♂️ 🧗🏽‍♂️ 🧗🏾‍♂️ 🧗🏿‍♂️",
    "🧗‍♀️": "🧗🏻‍♀️ 🧗🏼‍♀️ 🧗🏽‍♀️ 🧗🏾‍♀️ 🧗🏿‍♀️",
    "🏇": "🏇🏻 🏇🏼 🏇🏽 🏇🏾 🏇🏿",
    "🏂": "🏂🏻 🏂🏼 🏂🏽 🏂🏾 🏂🏿",
    "🏌️": "🏌🏻 🏌🏼 🏌🏽 🏌🏾 🏌🏿",
    "🏌️‍♂️": "🏌🏻‍♂️ 🏌🏼‍♂️ 🏌🏽‍♂️ 🏌🏾‍♂️ 🏌🏿‍♂️",
    "🏌️‍♀️": "🏌🏻‍♀️ 🏌🏼‍♀️ 🏌🏽‍♀️ 🏌🏾‍♀️ 🏌🏿‍♀️",
    "🏄": "🏄🏻 🏄🏼 🏄🏽 🏄🏾 🏄🏿",
    "🏄‍♂️": "🏄🏻‍♂️ 🏄🏼‍♂️ 🏄🏽‍♂️ 🏄🏾‍♂️ 🏄🏿‍♂️",
    "🏄‍♀️": "🏄🏻‍♀️ 🏄🏼‍♀️ 🏄🏽‍♀️ 🏄🏾‍♀️ 🏄🏿‍♀️",
    "🚣": "🚣🏻 🚣🏼 🚣🏽 🚣🏾 🚣🏿",
    "🚣‍♂️": "🚣🏻‍♂️ 🚣🏼‍♂️ 🚣🏽‍♂️ 🚣🏾‍♂️ 🚣🏿‍♂️",
    "🚣‍♀️": "🚣🏻‍♀️ 🚣🏼‍♀️ 🚣🏽‍♀️ 🚣🏾‍♀️ 🚣🏿‍♀️",
    "🏊": "🏊🏻 🏊🏼 🏊🏽 🏊🏾 🏊🏿",
    "🏊‍♂️": "🏊🏻‍♂️ 🏊🏼‍♂️ 🏊🏽‍♂️ 🏊🏾‍♂️ 🏊🏿‍♂️",
    "🏊‍♀️": "🏊🏻‍♀️ 🏊🏼‍♀️ 🏊🏽‍♀️ 🏊🏾‍♀️ 🏊🏿‍♀️",
    "⛹️": "⛹🏻 ⛹🏼 ⛹🏽 ⛹🏾 ⛹🏿",
    "⛹️‍♂️": "⛹🏻‍♂️ ⛹🏼‍♂️ ⛹🏽‍♂️ ⛹🏾‍♂️ ⛹🏿‍♂️",
    "⛹️‍♀️": "⛹🏻‍♀️ ⛹🏼‍♀️ ⛹🏽‍♀️ ⛹🏾‍♀️ ⛹🏿‍♀️",
    "🏋️": "🏋🏻 🏋🏼 🏋🏽 🏋🏾 🏋🏿",
    "🏋️‍♂️": "🏋🏻‍♂️ 🏋🏼‍♂️ 🏋🏽‍♂️ 🏋🏾‍♂️ 🏋🏿‍♂️",
    "🏋️‍♀️": "🏋🏻‍♀️ 🏋🏼‍♀️ 🏋🏽‍♀️ 🏋🏾‍♀️ 🏋🏿‍♀️",
    "🚴": "🚴🏻 🚴🏼 🚴🏽 🚴🏾 🚴🏿",
    "🚴‍♂️": "🚴🏻‍♂️ 🚴🏼‍♂️ 🚴🏽‍♂️ 🚴🏾‍♂️ 🚴🏿‍♂️",
    "🚴‍♀️": "🚴🏻‍♀️ 🚴🏼‍♀️ 🚴🏽‍♀️ 🚴🏾‍♀️ 🚴🏿‍♀️",
    "🚵": "🚵🏻 🚵🏼 🚵🏽 🚵🏾 🚵🏿",
    "🚵‍♂️": "🚵🏻‍♂️ 🚵🏼‍♂️ 🚵🏽‍♂️ 🚵🏾‍♂️ 🚵🏿‍♂️",
    "🚵‍♀️": "🚵🏻‍♀️ 🚵🏼‍♀️ 🚵🏽‍♀️ 🚵🏾‍♀️ 🚵🏿‍♀️",
    "🤸": "🤸🏻 🤸🏼 🤸🏽 🤸🏾 🤸🏿",
    "🤸‍♂️": "🤸🏻‍♂️ 🤸🏼‍♂️ 🤸🏽‍♂️ 🤸🏾‍♂️ 🤸🏿‍♂️",
    "🤸‍♀️": "🤸🏻‍♀️ 🤸🏼‍♀️ 🤸🏽‍♀️ 🤸🏾‍♀️ 🤸🏿‍♀️",
    "🤼": "🤼🏻 🤼🏼 🤼🏽 🤼🏾 🤼🏿",
    "🤼‍♂️": "🤼🏻‍♂️ 🤼🏼‍♂️ 🤼🏽‍♂️ 🤼🏾‍♂️ 🤼🏿‍♂️",
    "🤼‍♀️": "🤼🏻‍♀️ 🤼🏼‍♀️ 🤼🏽‍♀️ 🤼🏾‍♀️ 🤼🏿‍♀️ 🧑🏻‍🫯‍🧑🏼 🧑🏻‍🫯‍🧑🏽 🧑🏻‍🫯‍🧑🏾 🧑🏻‍🫯‍🧑🏿 🧑🏼‍🫯‍🧑🏻 🧑🏼‍🫯‍🧑🏽 🧑🏼‍🫯‍🧑🏾 🧑🏼‍🫯‍🧑🏿 🧑🏽‍🫯‍🧑🏻 🧑🏽‍🫯‍🧑🏼 🧑🏽‍🫯‍🧑🏾 🧑🏽‍🫯‍🧑🏿 🧑🏾‍🫯‍🧑🏻 🧑🏾‍🫯‍🧑🏼 🧑🏾‍🫯‍🧑🏽 🧑🏾‍🫯‍🧑🏿 🧑🏿‍🫯‍🧑🏻 🧑🏿‍🫯‍🧑🏼 🧑🏿‍🫯‍🧑🏽 🧑🏿‍🫯‍🧑🏾 👨🏻‍🫯‍👨🏼 👨🏻‍🫯‍👨🏽 👨🏻‍🫯‍👨🏾 👨🏻‍🫯‍👨🏿 👨🏼‍🫯‍👨🏻 👨🏼‍🫯‍👨🏽 👨🏼‍🫯‍👨🏾 👨🏼‍🫯‍👨🏿 👨🏽‍🫯‍👨🏻 👨🏽‍🫯‍👨🏼 👨🏽‍🫯‍👨🏾 👨🏽‍🫯‍👨🏿 👨🏾‍🫯‍👨🏻 👨🏾‍🫯‍👨🏼 👨🏾‍🫯‍👨🏽 👨🏾‍🫯‍👨🏿 👨🏿‍🫯‍👨🏻 👨🏿‍🫯‍👨🏼 👨🏿‍🫯‍👨🏽 👨🏿‍🫯‍👨🏾 👩🏻‍🫯‍👩🏼 👩🏻‍🫯‍👩🏽 👩🏻‍🫯‍👩🏾 👩🏻‍🫯‍👩🏿 👩🏼‍🫯‍👩🏻 👩🏼‍🫯‍👩🏽 👩🏼‍🫯‍👩🏾 👩🏼‍🫯‍👩🏿 👩🏽‍🫯‍👩🏻 👩🏽‍🫯‍👩🏼 👩🏽‍🫯‍👩🏾 👩🏽‍🫯‍👩🏿 👩🏾‍🫯‍👩🏻 👩🏾‍🫯‍👩🏼 👩🏾‍🫯‍👩🏽 👩🏾‍🫯‍👩🏿 👩🏿‍🫯‍👩🏻 👩🏿‍🫯‍👩🏼 👩🏿‍🫯‍👩🏽 👩🏿‍🫯‍👩🏾",
    "🤽": "🤽🏻 🤽🏼 🤽🏽 🤽🏾 🤽🏿",
    "🤽‍♂️": "🤽🏻‍♂️ 🤽🏼‍♂️ 🤽🏽‍♂️ 🤽🏾‍♂️ 🤽🏿‍♂️",
    "🤽‍♀️": "🤽🏻‍♀️ 🤽🏼‍♀️ 🤽🏽‍♀️ 🤽🏾‍♀️ 🤽🏿‍♀️",
    "🤾": "🤾🏻 🤾🏼 🤾🏽 🤾🏾 🤾🏿",
    "🤾‍♂️": "🤾🏻‍♂️ 🤾🏼‍♂️ 🤾🏽‍♂️ 🤾🏾‍♂️ 🤾🏿‍♂️",
    "🤾‍♀️": "🤾🏻‍♀️ 🤾🏼‍♀️ 🤾🏽‍♀️ 🤾🏾‍♀️ 🤾🏿‍♀️",
    "🤹": "🤹🏻 🤹🏼 🤹🏽 🤹🏾 🤹🏿",
    "🤹‍♂️": "🤹🏻‍♂️ 🤹🏼‍♂️ 🤹🏽‍♂️ 🤹🏾‍♂️ 🤹🏿‍♂️",
    "🤹‍♀️": "🤹🏻‍♀️ 🤹🏼‍♀️ 🤹🏽‍♀️ 🤹🏾‍♀️ 🤹🏿‍♀️",
    "🧘": "🧘🏻 🧘🏼 🧘🏽 🧘🏾 🧘🏿",
    "🧘‍♂️": "🧘🏻‍♂️ 🧘🏼‍♂️ 🧘🏽‍♂️ 🧘🏾‍♂️ 🧘🏿‍♂️",
    "🧘‍♀️": "🧘🏻‍♀️ 🧘🏼‍♀️ 🧘🏽‍♀️ 🧘🏾‍♀️ 🧘🏿‍♀️",
    "🛀": "🛀🏻 🛀🏼 🛀🏽 🛀🏾 🛀🏿",
    "🛌": "🛌🏻 🛌🏼 🛌🏽 🛌🏾 🛌🏿",
    "🧑‍🤝‍🧑": "🧑🏻‍🤝‍🧑🏻 🧑🏻‍🤝‍🧑🏼 🧑🏻‍🤝‍🧑🏽 🧑🏻‍🤝‍🧑🏾 🧑🏻‍🤝‍🧑🏿 🧑🏼‍🤝‍🧑🏻 🧑🏼‍🤝‍🧑🏼 🧑🏼‍🤝‍🧑🏽 🧑🏼‍🤝‍🧑🏾 🧑🏼‍🤝‍🧑🏿 🧑🏽‍🤝‍🧑🏻 🧑🏽‍🤝‍🧑🏼 🧑🏽‍🤝‍🧑🏽 🧑🏽‍🤝‍🧑🏾 🧑🏽‍🤝‍🧑🏿 🧑🏾‍🤝‍🧑🏻 🧑🏾‍🤝‍🧑🏼 🧑🏾‍🤝‍🧑🏽 🧑🏾‍🤝‍🧑🏾 🧑🏾‍🤝‍🧑🏿 🧑🏿‍🤝‍🧑🏻 🧑🏿‍🤝‍🧑🏼 🧑🏿‍🤝‍🧑🏽 🧑🏿‍🤝‍🧑🏾 🧑🏿‍🤝‍🧑🏿",
    "👭": "👭🏻 👩🏻‍🤝‍👩🏼 👩🏻‍🤝‍👩🏽 👩🏻‍🤝‍👩🏾 👩🏻‍🤝‍👩🏿 👩🏼‍🤝‍👩🏻 👭🏼 👩🏼‍🤝‍👩🏽 👩🏼‍🤝‍👩🏾 👩🏼‍🤝‍👩🏿 👩🏽‍🤝‍👩🏻 👩🏽‍🤝‍👩🏼 👭🏽 👩🏽‍🤝‍👩🏾 👩🏽‍🤝‍👩🏿 👩🏾‍🤝‍👩🏻 👩🏾‍🤝‍👩🏼 👩🏾‍🤝‍👩🏽 👭🏾 👩🏾‍🤝‍👩🏿 👩🏿‍🤝‍👩🏻 👩🏿‍🤝‍👩🏼 👩🏿‍🤝‍👩🏽 👩🏿‍🤝‍👩🏾 👭🏿",
    "👫": "👫🏻 👩🏻‍🤝‍👨🏼 👩🏻‍🤝‍👨🏽 👩🏻‍🤝‍👨🏾 👩🏻‍🤝‍👨🏿 👩🏼‍🤝‍👨🏻 👫🏼 👩🏼‍🤝‍👨🏽 👩🏼‍🤝‍👨🏾 👩🏼‍🤝‍👨🏿 👩🏽‍🤝‍👨🏻 👩🏽‍🤝‍👨🏼 👫🏽 👩🏽‍🤝‍👨🏾 👩🏽‍🤝‍👨🏿 👩🏾‍🤝‍👨🏻 👩🏾‍🤝‍👨🏼 👩🏾‍🤝‍👨🏽 👫🏾 👩🏾‍🤝‍👨🏿 👩🏿‍🤝‍👨🏻 👩🏿‍🤝‍👨🏼 👩🏿‍🤝‍👨🏽 👩🏿‍🤝‍👨🏾 👫🏿",
    "👬": "👬🏻 👨🏻‍🤝‍👨🏼 👨🏻‍🤝‍👨🏽 👨🏻‍🤝‍👨🏾 👨🏻‍🤝‍👨🏿 👨🏼‍🤝‍👨🏻 👬🏼 👨🏼‍🤝‍👨🏽 👨🏼‍🤝‍👨🏾 👨🏼‍🤝‍👨🏿 👨🏽‍🤝‍👨🏻 👨🏽‍🤝‍👨🏼 👬🏽 👨🏽‍🤝‍👨🏾 👨🏽‍🤝‍👨🏿 👨🏾‍🤝‍👨🏻 👨🏾‍🤝‍👨🏼 👨🏾‍🤝‍👨🏽 👬🏾 👨🏾‍🤝‍👨🏿 👨🏿‍🤝‍👨🏻 👨🏿‍🤝‍👨🏼 👨🏿‍🤝‍👨🏽 👨🏿‍🤝‍👨🏾 👬🏿",
    "💏": "💏🏻 💏🏼 💏🏽 💏🏾 💏🏿 🧑🏻‍❤️‍💋‍🧑🏼 🧑🏻‍❤️‍💋‍🧑🏽 🧑🏻‍❤️‍💋‍🧑🏾 🧑🏻‍❤️‍💋‍🧑🏿 🧑🏼‍❤️‍💋‍🧑🏻 🧑🏼‍❤️‍💋‍🧑🏽 🧑🏼‍❤️‍💋‍🧑🏾 🧑🏼‍❤️‍💋‍🧑🏿 🧑🏽‍❤️‍💋‍🧑🏻 🧑🏽‍❤️‍💋‍🧑🏼 🧑🏽‍❤️‍💋‍🧑🏾 🧑🏽‍❤️‍💋‍🧑🏿 🧑🏾‍❤️‍💋‍🧑🏻 🧑🏾‍❤️‍💋‍🧑🏼 🧑🏾‍❤️‍💋‍🧑🏽 🧑🏾‍❤️‍💋‍🧑🏿 🧑🏿‍❤️‍💋‍🧑🏻 🧑🏿‍❤️‍💋‍🧑🏼 🧑🏿‍❤️‍💋‍🧑🏽 🧑🏿‍❤️‍💋‍🧑🏾",
    "👩‍❤️‍💋‍👨": "👩🏻‍❤️‍💋‍👨🏻 👩🏻‍❤️‍💋‍👨🏼 👩🏻‍❤️‍💋‍👨🏽 👩🏻‍❤️‍💋‍👨🏾 👩🏻‍❤️‍💋‍👨🏿 👩🏼‍❤️‍💋‍👨🏻 👩🏼‍❤️‍💋‍👨🏼 👩🏼‍❤️‍💋‍👨🏽 👩🏼‍❤️‍💋‍👨🏾 👩🏼‍❤️‍💋‍👨🏿 👩🏽‍❤️‍💋‍👨🏻 👩🏽‍❤️‍💋‍👨🏼 👩🏽‍❤️‍💋‍👨🏽 👩🏽‍❤️‍💋‍👨🏾 👩🏽‍❤️‍💋‍👨🏿 👩🏾‍❤️‍💋‍👨🏻 👩🏾‍❤️‍💋‍👨🏼 👩🏾‍❤️‍💋‍👨🏽 👩🏾‍❤️‍💋‍👨🏾 👩🏾‍❤️‍💋‍👨🏿 👩🏿‍❤️‍💋‍👨🏻 👩🏿‍❤️‍💋‍👨🏼 👩🏿‍❤️‍💋‍👨🏽 👩🏿‍❤️‍💋‍👨🏾 👩🏿‍❤️‍💋‍👨🏿",
    "👨‍❤️‍💋‍👨": "👨🏻‍❤️‍💋‍👨🏻 👨🏻‍❤️‍💋‍👨🏼 👨🏻‍❤️‍💋‍👨🏽 👨🏻‍❤️‍💋‍👨🏾 👨🏻‍❤️‍💋‍👨🏿 👨🏼‍❤️‍💋‍👨🏻 👨🏼‍❤️‍💋‍👨🏼 👨🏼‍❤️‍💋‍👨🏽 👨🏼‍❤️‍💋‍👨🏾 👨🏼‍❤️‍💋‍👨🏿 👨🏽‍❤️‍💋‍👨🏻 👨🏽‍❤️‍💋‍👨🏼 👨🏽‍❤️‍💋‍👨🏽 👨🏽‍❤️‍💋‍👨🏾 👨🏽‍❤️‍💋‍👨🏿 👨🏾‍❤️‍💋‍👨🏻 👨🏾‍❤️‍💋‍👨🏼 👨🏾‍❤️‍💋‍👨🏽 👨🏾‍❤️‍💋‍👨🏾 👨🏾‍❤️‍💋‍👨🏿 👨🏿‍❤️‍💋‍👨🏻 👨🏿‍❤️‍💋‍👨🏼 👨🏿‍❤️‍💋‍👨🏽 👨🏿‍❤️‍💋‍👨🏾 👨🏿‍❤️‍💋‍👨🏿",
    "👩‍❤️‍💋‍👩": "👩🏻‍❤️‍💋‍👩🏻 👩🏻‍❤️‍💋‍👩🏼 👩🏻‍❤️‍💋‍👩🏽 👩🏻‍❤️‍💋‍👩🏾 👩🏻‍❤️‍💋‍👩🏿 👩🏼‍❤️‍💋‍👩🏻 👩🏼‍❤️‍💋‍👩🏼 👩🏼‍❤️‍💋‍👩🏽 👩🏼‍❤️‍💋‍👩🏾 👩🏼‍❤️‍💋‍👩🏿 👩🏽‍❤️‍💋‍👩🏻 👩🏽‍❤️‍💋‍👩🏼 👩🏽‍❤️‍💋‍👩🏽 👩🏽‍❤️‍💋‍👩🏾 👩🏽‍❤️‍💋‍👩🏿 👩🏾‍❤️‍💋‍👩🏻 👩🏾‍❤️‍💋‍👩🏼 👩🏾‍❤️‍💋‍👩🏽 👩🏾‍❤️‍💋‍👩🏾 👩🏾‍❤️‍💋‍👩🏿 👩🏿‍❤️‍💋‍👩🏻 👩🏿‍❤️‍💋‍👩🏼 👩🏿‍❤️‍💋‍👩🏽 👩🏿‍❤️‍💋‍👩🏾 👩🏿‍❤️‍💋‍👩🏿",
    "💑": "💑🏻 💑🏼 💑🏽 💑🏾 💑🏿 🧑🏻‍❤️‍🧑🏼 🧑🏻‍❤️‍🧑🏽 🧑🏻‍❤️‍🧑🏾 🧑🏻‍❤️‍🧑🏿 🧑🏼‍❤️‍🧑🏻 🧑🏼‍❤️‍🧑🏽 🧑🏼‍❤️‍🧑🏾 🧑🏼‍❤️‍🧑🏿 🧑🏽‍❤️‍🧑🏻 🧑🏽‍❤️‍🧑🏼 🧑🏽‍❤️‍🧑🏾 🧑🏽‍❤️‍🧑🏿 🧑🏾‍❤️‍🧑🏻 🧑🏾‍❤️‍🧑🏼 🧑🏾‍❤️‍🧑🏽 🧑🏾‍❤️‍🧑🏿 🧑🏿‍❤️‍🧑🏻 🧑🏿‍❤️‍🧑🏼 🧑🏿‍❤️‍🧑🏽 🧑🏿‍❤️‍🧑🏾",
    "👩‍❤️‍👨": "👩🏻‍❤️‍👨🏻 👩🏻‍❤️‍👨🏼 👩🏻‍❤️‍👨🏽 👩🏻‍❤️‍👨🏾 👩🏻‍❤️‍👨🏿 👩🏼‍❤️‍👨🏻 👩🏼‍❤️‍👨🏼 👩🏼‍❤️‍👨🏽 👩🏼‍❤️‍👨🏾 👩🏼‍❤️‍👨🏿 👩🏽‍❤️‍👨🏻 👩🏽‍❤️‍👨🏼 👩🏽‍❤️‍👨🏽 👩🏽‍❤️‍👨🏾 👩🏽‍❤️‍👨🏿 👩🏾‍❤️‍👨🏻 👩🏾‍❤️‍👨🏼 👩🏾‍❤️‍👨🏽 👩🏾‍❤️‍👨🏾 👩🏾‍❤️‍👨🏿 👩🏿‍❤️‍👨🏻 👩🏿‍❤️‍👨🏼 👩🏿‍❤️‍👨🏽 👩🏿‍❤️‍👨🏾 👩🏿‍❤️‍👨🏿",
    "👨‍❤️‍👨": "👨🏻‍❤️‍👨🏻 👨🏻‍❤️‍👨🏼 👨🏻‍❤️‍👨🏽 👨🏻‍❤️‍👨🏾 👨🏻‍❤️‍👨🏿 👨🏼‍❤️‍👨🏻 👨🏼‍❤️‍👨🏼 👨🏼‍❤️‍👨🏽 👨🏼‍❤️‍👨🏾 👨🏼‍❤️‍👨🏿 👨🏽‍❤️‍👨🏻 👨🏽‍❤️‍👨🏼 👨🏽‍❤️‍👨🏽 👨🏽‍❤️‍👨🏾 👨🏽‍❤️‍👨🏿 👨🏾‍❤️‍👨🏻 👨🏾‍❤️‍👨🏼 👨🏾‍❤️‍👨🏽 👨🏾‍❤️‍👨🏾 👨🏾‍❤️‍👨🏿 👨🏿‍❤️‍👨🏻 👨🏿‍❤️‍👨🏼 👨🏿‍❤️‍👨🏽 👨🏿‍❤️‍👨🏾 👨🏿‍❤️‍👨🏿",
    "👩‍❤️‍👩": "👩🏻‍❤️‍👩🏻 👩🏻‍❤️‍👩🏼 👩🏻‍❤️‍👩🏽 👩🏻‍❤️‍👩🏾 👩🏻‍❤️‍👩🏿 👩🏼‍❤️‍👩🏻 👩🏼‍❤️‍👩🏼 👩🏼‍❤️‍👩🏽 👩🏼‍❤️‍👩🏾 👩🏼‍❤️‍👩🏿 👩🏽‍❤️‍👩🏻 👩🏽‍❤️‍👩🏼 👩🏽‍❤️‍👩🏽 👩🏽‍❤️‍👩🏾 👩🏽‍❤️‍👩🏿 👩🏾‍❤️‍👩🏻 👩🏾‍❤️‍👩🏼 👩🏾‍❤️‍👩🏽 👩🏾‍❤️‍👩🏾 👩🏾‍❤️‍👩🏿 👩🏿‍❤️‍👩🏻 👩🏿‍❤️‍👩🏼 👩🏿‍❤️‍👩🏽 👩🏿‍❤️‍👩🏾 👩🏿‍❤️‍👩🏿"
  };
  const recentissime = new Set("🫫 🫩 🫪 🫯 🫹 🫺 🫈 🫆 🫍 🫌 🪾 🫝 🫜 🛘 🛙 🪋 🪊 🪉 🪎 🪌 🪍 🪏 🫟 🇨🇶".split(" "));
  // Alcuni sistemi hanno ancora un carattere vuoto al posto delle emoji più nuove.
  const supporto = new Map();
  function disponibile(emoji) {
    if (!recentissime.has(emoji)) return true;
    if (supporto.has(emoji)) return supporto.get(emoji);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d", {willReadFrequently:true});
    if (!ctx) return true;
    ctx.font = '22px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.fillText(emoji, 0, 25);
    const pixel = ctx.getImageData(0, 0, 32, 32).data;
    let colore = false;
    for (let i = 0; i < pixel.length; i += 4) {
      if (pixel[i+3] && (pixel[i] !== pixel[i+1] || pixel[i+1] !== pixel[i+2])) { colore = true; break; }
    }
    supporto.set(emoji, colore);
    return colore;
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
    let attiva = "Faccine";
    function gruppo(nome) {
      attiva = nome;
      toni.hidden = true;
      for (const btn of schede) {
        const selezionata = btn.dataset.gruppo === nome;
        btn.setAttribute("aria-selected", String(selezionata));
        btn.tabIndex = selezionata ? 0 : -1;
      }
      griglia.setAttribute("aria-labelledby", id + "-" + nome);
      griglia.innerHTML = gruppi[nome].filter(disponibile).map((emoji, i) =>
        '<button type="button" tabindex="' + (i ? -1 : 0) + '" data-emoji="' + emoji + '"' +
        (varianti[emoji] ? ' data-varianti title="Tieni premuto per le varianti" aria-keyshortcuts="Shift+Enter"' : '') + '>' + emoji + '</button>').join("") ||
        '<span class="gs-chat-vuoto">Qui troverai le ultime emoji che hai usato.</span>';
      griglia.scrollTop = 0;
    }
    function mostraVarianti(btn) {
      const lista = varianti[btn.dataset.emoji];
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
      const pulsanti = inSchede ? schede : Array.from(btn.parentElement.querySelectorAll("button"));
      const indice = pulsanti.indexOf(btn);
      const colonne = toni.contains(btn) ? 6 : Number(getComputedStyle(griglia).getPropertyValue("--colonne"));
      if (inSchede && e.key === "ArrowDown") return griglia.querySelector("button")?.focus();
      if (!inSchede && indice < colonne && e.key === "ArrowUp") return pannello.querySelector("[aria-selected=true]").focus();
      const destinazioni = {
        ArrowLeft: indice - 1, ArrowRight: indice + 1,
        ArrowUp: indice - colonne, ArrowDown: indice + colonne,
        Home: 0, End: pulsanti.length - 1
      };
      const nuovo = pulsanti[destinazioni[e.key]];
      if (!nuovo) return;
      if (inSchede) gruppo(nuovo.dataset.gruppo);
      else { btn.tabIndex = -1; nuovo.tabIndex = 0; }
      nuovo.focus();
    };
    function adatta() {
      if (!form.isConnected) return chiudiEmoji();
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
      gruppo(attiva);
      aperto = {pannello, pulsante, adatta, toni};
      adatta();
      pannello.hidden = false;
      pulsante.setAttribute("aria-expanded","true");
      pannello.querySelector("[aria-selected=true]").focus({preventScroll:true});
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
  }

  window.ChatLobby = { collega, messaggio, aggiungi, chiudiEmoji };
})();
