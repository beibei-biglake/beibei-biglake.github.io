// Call once in bind pose before blending. Pass the GLTF scene and its SkinnedMesh.
// Run returned function after pose blending, before rendering.
export function makeFootLock(scene, mesh) {
  const bone = name => mesh.skeleton.getBoneByName(name)
  const board = bone('board_root')
  scene.updateWorldMatrix(true, true)
  const locks = ['foot_L', 'foot_R'].map(name => {
    const foot = bone(name)
    const local = board.worldToLocal(foot.getWorldPosition(foot.position.clone()))
    return { foot, local, scratch: local.clone() }
  })
  return () => {
    scene.updateWorldMatrix(true, true)
    for (const { foot, local, scratch } of locks) {
      board.localToWorld(scratch.copy(local))
      foot.position.copy(foot.parent.worldToLocal(scratch))
      foot.updateMatrixWorld(true)
    }
  }
}
