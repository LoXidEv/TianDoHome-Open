<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCustomComponent } from './custom'

const props = defineProps({
    name: {
        type: String,
        default: '',
    },
    propsData: {
        type: Object,
        default: () => ({}),
    },
})

const { t } = useI18n()
const component = computed(() => getCustomComponent(props.name))
</script>

<template>
    <div class="custom_section">
        <component v-if="component" :is="component" v-bind="propsData" />
        <div v-else class="custom_missing">{{ t('custom.missing', { name }) }}</div>
    </div>
</template>

<style scoped>
.custom_section {
    width: 100%;
}

.custom_missing {
    padding: 12px 0;
    border-bottom: 1px solid #d9534f;
    color: #b04a4a;
    font-size: 13px;
}
</style>
