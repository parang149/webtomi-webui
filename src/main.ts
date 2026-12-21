import './index.css'
import './detail.css'
import { createApp } from 'vue'
import ui from '@nuxt/ui/vue-plugin'
import AuthGate from './AuthGate.vue'
import { installScrollUnlock } from './scroll-unlock'

createApp(AuthGate).use(ui).mount('#app')
installScrollUnlock()
