<template>
  <div class="q-gutter-sm">
    <div class="text-caption">
      {{
        $t(
          'Keep both devices on the same network. Exchange codes only with the intended person. They include local connection details. No relay or hosted account is used.',
        )
      }}
    </div>
    <q-btn flat dense no-caps :label="$t('Create offer')" @click="connect('send')" :disable="!!pc" />
    <q-input
      dense
      v-model="remote"
      type="textarea"
      rows="2"
      :label="$t('Paste the other device’s code')"
      maxlength="64000"
    />
    <q-btn dense flat no-caps :label="$t('Answer offer')" :disable="!!pc || !remote" @click="connect('receive')" />
    <q-btn
      dense
      flat
      no-caps
      :label="$t('Accept answer')"
      :disable="role !== 'send' || !remote || ready"
      @click="accept"
    />
    <q-input
      v-if="code"
      dense
      readonly
      :label="$t('Your code')"
      type="textarea"
      rows="2"
      :model-value="code"
      @focus="($event.target as HTMLTextAreaElement).select()"
    />
    <q-btn v-if="code" dense flat no-caps icon="content_copy" :label="$t('Copy code')" @click="copy" />
    <div v-if="ready && role === 'send'">
      <q-file dense v-model="file" :label="$t('File to send · up to 16 MiB')" />
      <q-btn flat dense no-caps :label="$t('Send file')" :disable="sent || !file" @click="send" />
    </div>
    <q-btn v-if="received" flat dense no-caps icon="download" :label="'Download ' + received.name" @click="save" />
    <div role="status">{{ status }}</div>
    <q-btn dense flat no-caps :label="$t('Disconnect')" v-if="pc" @click="close" />
  </div>
</template>
<script setup lang="ts">
import { ref, shallowRef, onBeforeUnmount } from 'vue';
import { maxTransfer, description, parseCode, Incoming, sendFile } from '@/services/peer';
import { download } from '@/services/browser';
import { copyToClipboard } from 'quasar';
const pc = shallowRef<RTCPeerConnection>(),
  file = shallowRef<File | null>(null),
  received = shallowRef<File>();
const role = ref(''),
  status = ref(''),
  code = ref(''),
  remote = ref(''),
  ready = ref(false),
  sent = ref(false);
let channel: RTCDataChannel | undefined;
function close() {
  const old = pc.value;
  pc.value = undefined;
  old?.close();
  channel = undefined;
  ready.value = sent.value = false;
  role.value = code.value = remote.value = status.value = '';
  file.value = null;
  received.value = undefined;
}
onBeforeUnmount(close);
async function copy() {
  try {
    await copyToClipboard(code.value);
  } catch {
    status.value = 'Select and copy the code manually.';
  }
}
function bind(peer: RTCPeerConnection, ch: RTCDataChannel) {
  if (channel || ch.label !== 'melani') {
    ch.close();
    return;
  }
  const incoming = new Incoming();
  channel = ch;
  ch.binaryType = 'arraybuffer';
  ch.onopen = () => {
    if (peer === pc.value) {
      ready.value = true;
      status.value = 'Connected';
    }
  };
  ch.onclose = () => {
    if (peer === pc.value) {
      ready.value = false;
      status.value = 'Connection closed';
    }
  };
  ch.onmessage = (e) => {
    if (peer !== pc.value) return;
    if (role.value === 'send') {
      if (e.data === 'received') status.value = 'File received by peer';
      return;
    }
    try {
      const result = incoming.add(e.data);
      status.value = incoming.received + ' / ' + incoming.size + ' bytes';
      if (result) {
        received.value = result;
        ch.send('received');
      }
    } catch (e) {
      ch.close();
      status.value = String(e);
    }
  };
}
async function connect(side: string) {
  try {
    const peer = (pc.value = new RTCPeerConnection({ iceServers: [] }));
    role.value = side;
    peer.onconnectionstatechange = () => {
      if (pc.value !== peer) return;
      if (peer.connectionState === 'connecting') status.value = 'Connecting to the other device…';
      if (peer.connectionState === 'failed' || peer.connectionState === 'disconnected') {
        ready.value = false;
        status.value =
          'Connection lost. Disconnect and retry on a network that allows direct connections between devices.';
      }
    };
    if (side === 'send') bind(peer, peer.createDataChannel('melani'));
    else {
      peer.ondatachannel = (e) => bind(peer, e.channel);
      await peer.setRemoteDescription(parseCode(remote.value, 'offer'));
    }
    const local = await description(peer);
    if (pc.value === peer) code.value = local;
  } catch (e) {
    close();
    status.value = String(e);
  }
}
async function accept() {
  try {
    await pc.value?.setRemoteDescription(parseCode(remote.value, 'answer'));
  } catch (e) {
    status.value = String(e);
  }
}
async function send() {
  if (channel && file.value)
    try {
      if (!file.value.size || file.value.size > maxTransfer) throw Error('Choose a non-empty file up to 16 MiB.');
      sent.value = true;
      status.value = 'Sending';
      await sendFile(channel, file.value);
    } catch (e) {
      status.value = String(e);
    }
}
async function save() {
  const f = received.value!;
  download(f.name, new Uint8Array(await f.arrayBuffer()));
}
</script>
